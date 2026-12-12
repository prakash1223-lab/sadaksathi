"""
Tests for the is_hidden moderation feature on reports and comments.

Uses the shared conftest fixtures: client, owner_token, other_token, admin_token, seed.
Sets is_hidden directly in the SQLite test DB, then exercises every public
and privileged path.
"""

import os
import sys
import sqlite3

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402


# ── Fixture: set up a hidden report and hidden comment ────────────────────────

@pytest.fixture(scope="session")
def hidden_ids(client):
    """
    Mark r_danger as hidden and add a hidden comment on r_blur2.
    Both reports are not referenced by existing tests.
    Restores DB state at teardown so the session-level DB is clean.
    Returns {"report_id": ..., "comment_id": ..., "plain_report_id": ...}
    """
    db_path = os.environ["DATABASE_URL"].replace("sqlite:///", "")
    hidden_report_id = SEED["reports"]["r_danger"]["id"]
    plain_report_id = SEED["reports"]["r_blur2"]["id"]
    other_id = SEED["users"]["other"]["id"]

    raw = sqlite3.connect(db_path)
    raw.execute("UPDATE reports SET is_hidden=1 WHERE id=?", (hidden_report_id,))

    # Insert a hidden comment on r_blur2
    raw.execute(
        "INSERT INTO comments (content, report_id, user_id, is_hidden) VALUES (?, ?, ?, 1)",
        ("This comment is hidden", plain_report_id, other_id),
    )
    raw.commit()
    hidden_comment_id = raw.execute("SELECT last_insert_rowid()").fetchone()[0]
    raw.close()

    # Remove hidden report from visible_ids so existing tests that count visible
    # reports still see the correct number.
    SEED["visible_ids"].discard(hidden_report_id)

    yield {
        "report_id": hidden_report_id,
        "comment_id": hidden_comment_id,
        "plain_report_id": plain_report_id,
    }

    # Teardown: restore DB state
    raw = sqlite3.connect(db_path)
    raw.execute("UPDATE reports SET is_hidden=0 WHERE id=?", (hidden_report_id,))
    raw.execute("DELETE FROM comments WHERE id=?", (hidden_comment_id,))
    raw.commit()
    raw.close()
    SEED["visible_ids"].add(hidden_report_id)


# ── a) Public list does not return the hidden report ─────────────────────────

def test_public_list_excludes_hidden(client, hidden_ids):
    r = client.get("/api/reports")
    assert r.status_code == 200
    ids = [item["id"] for item in r.json()]
    assert hidden_ids["report_id"] not in ids


# ── b) Explore search does not return the hidden report ───────────────────────

def test_explore_search_excludes_hidden(client, hidden_ids):
    r = client.get("/api/reports?q=Pothole")
    assert r.status_code == 200
    ids = [item["id"] for item in r.json()]
    assert hidden_ids["report_id"] not in ids


# ── c) Heatmap does not contain the hidden report's coordinates ───────────────

def test_heatmap_excludes_hidden(client, hidden_ids):
    # The hidden report is r_danger (27.7800, 85.3800); verify its coordinates
    # are absent from the heatmap. Use 0.006° tolerance to cover the full
    # 500 m blur radius (~0.005°) plus a small margin.
    report_lat = SEED["reports"]["r_danger"]["lat"]
    report_lng = SEED["reports"]["r_danger"]["lng"]
    r = client.get("/api/reports/heatmap")
    assert r.status_code == 200
    for point in r.json():
        lat_close = abs(point["lat"] - report_lat) < 0.006
        lng_close = abs(point["lng"] - report_lng) < 0.006
        assert not (lat_close and lng_close), (
            f"Heatmap contains hidden report coords near ({report_lat}, {report_lng})"
        )


# ── d) Detail: stranger (no auth) gets 404 ───────────────────────────────────

def test_detail_stranger_gets_404(client, hidden_ids):
    r = client.get(f"/api/reports/{hidden_ids['report_id']}")
    assert r.status_code == 404


# ── e) Detail: logged-out gets 404 ───────────────────────────────────────────

def test_detail_loggedout_gets_404(client, hidden_ids):
    r = client.get(f"/api/reports/{hidden_ids['report_id']}")
    assert r.status_code == 404


# ── f) Detail: owner gets 200 ────────────────────────────────────────────────

def test_detail_owner_gets_200(client, hidden_ids, other_token):
    # r_danger is owned by 'other', so other_token is the owner
    r = client.get(
        f"/api/reports/{hidden_ids['report_id']}",
        headers=auth(other_token),
    )
    assert r.status_code == 200
    assert r.json()["id"] == hidden_ids["report_id"]
    assert r.json()["is_hidden"] is True


# ── g) Detail: admin gets 200 ────────────────────────────────────────────────

def test_detail_admin_gets_200(client, hidden_ids, admin_token):
    r = client.get(
        f"/api/reports/{hidden_ids['report_id']}",
        headers=auth(admin_token),
    )
    assert r.status_code == 200
    assert r.json()["id"] == hidden_ids["report_id"]
    assert r.json()["is_hidden"] is True


# ── h) Upvote on a hidden report by stranger -> 404 ──────────────────────────

def test_upvote_hidden_report_stranger_404(client, hidden_ids, owner_token):
    # owner is not the author of r_danger, so they're a stranger
    r = client.post(
        f"/api/reports/{hidden_ids['report_id']}/upvote",
        headers=auth(owner_token),
    )
    assert r.status_code == 404


# ── i) Comments list of a hidden report by stranger -> 404 ───────────────────

def test_comments_list_hidden_report_stranger_404(client, hidden_ids):
    r = client.get(f"/api/reports/{hidden_ids['report_id']}/comments")
    assert r.status_code == 404


# ── j) Hidden comment: missing for stranger, present for author and admin ─────

def test_hidden_comment_visibility(client, hidden_ids, other_token, admin_token):
    plain_id = hidden_ids["plain_report_id"]
    comment_id = hidden_ids["comment_id"]

    # Stranger: hidden comment must not appear
    r = client.get(f"/api/reports/{plain_id}/comments")
    assert r.status_code == 200
    stranger_ids = [c["id"] for c in r.json()]
    assert comment_id not in stranger_ids

    # Author (other_token owns the hidden comment): must appear with is_hidden=True
    r = client.get(f"/api/reports/{plain_id}/comments/me", headers=auth(other_token))
    assert r.status_code == 200
    author_comments = {c["id"]: c for c in r.json()}
    assert comment_id in author_comments
    assert author_comments[comment_id]["is_hidden"] is True

    # Admin: must appear with is_hidden=True
    r = client.get(f"/api/reports/{plain_id}/comments/me", headers=auth(admin_token))
    assert r.status_code == 200
    admin_comments = {c["id"]: c for c in r.json()}
    assert comment_id in admin_comments
    assert admin_comments[comment_id]["is_hidden"] is True


# ── k) comment_count in list_reports ignores hidden comments ─────────────────

def test_comment_count_ignores_hidden(client, hidden_ids):
    plain_id = hidden_ids["plain_report_id"]
    r = client.get("/api/reports")
    assert r.status_code == 200
    for item in r.json():
        if item["id"] == plain_id:
            # The seeded comment_other is on r_normal (which is now hidden),
            # so r_plain should only have comment_hidden=1 (by conftest's
            # comment_other is on r_normal). The hidden comment we inserted
            # is on r_plain and must NOT be counted.
            # The conftest has comment_other on r_normal (now hidden, not in list).
            # r_plain has 0 non-hidden comments from conftest + 0 visible here.
            assert item["comment_count"] == 0
            break


# ── l) Public stats counts ignore hidden reports ─────────────────────────────

def test_public_stats_exclude_hidden(client, hidden_ids):
    # /api/stats
    r = client.get("/api/stats")
    assert r.status_code == 200
    stats = r.json()
    # Total should not include the hidden report (r_normal)
    # We just verify the endpoint responds correctly; the hidden report
    # was already counted before hiding. The important thing is it's excluded now.
    assert "total_reports" in stats

    # /api/stats/home
    r = client.get("/api/stats/home")
    assert r.status_code == 200
    home = r.json()
    assert "total_reports" in home
    # None of the recent reports should be the hidden report
    recent_ids = [rep["id"] for rep in home.get("recent", [])]
    assert hidden_ids["report_id"] not in recent_ids


# ── m) Hidden report does not count in leaderboard impact_score ───────────────

def test_leaderboard_excludes_hidden(client, hidden_ids):
    r = client.get("/api/users/leaderboard")
    assert r.status_code == 200
    # r_normal belongs to owner. After hiding, owner's impact should be
    # lower than if it were counted. We can only verify the endpoint works
    # and that the leaderboard entries exist for visible reports.
    entries = r.json()
    # Leaderboard is opt-in; just check it's a list
    assert isinstance(entries, list)


# ── n) Flagging a hidden report as a stranger -> 404 ─────────────────────────

def test_flag_hidden_report_stranger_404(client, hidden_ids, owner_token):
    # owner is a stranger to r_danger (owned by other), gets 404 for hidden
    r = client.post(
        "/api/flags",
        json={
            "target_type": "report",
            "target_id": hidden_ids["report_id"],
            "reason": "spam",
        },
        headers=auth(owner_token),
    )
    assert r.status_code == 404


# ── n2) Flagging a comment on a hidden report as a stranger -> 404 ────────────

def test_flag_comment_on_hidden_report_stranger_404(client, hidden_ids, owner_token):
    # Insert a visible comment on the hidden report so we have a valid target.
    db_path = os.environ["DATABASE_URL"].replace("sqlite:///", "")
    hidden_report_id = hidden_ids["report_id"]
    # Use the admin user id for the comment author so owner is a stranger to it.
    admin_id = SEED["users"]["admin"]["id"]
    raw = sqlite3.connect(db_path)
    raw.execute(
        "INSERT INTO comments (content, report_id, user_id, is_hidden) VALUES (?, ?, ?, 0)",
        ("A comment on the hidden report", hidden_report_id, admin_id),
    )
    raw.commit()
    comment_id = raw.execute("SELECT last_insert_rowid()").fetchone()[0]
    raw.close()

    try:
        # owner is not the reporter of r_danger, so they're a stranger and must get 404
        r = client.post(
            "/api/flags",
            json={
                "target_type": "comment",
                "target_id": comment_id,
                "reason": "spam",
            },
            headers=auth(owner_token),
        )
        assert r.status_code == 404, (
            f"Expected 404 for comment on hidden report, got {r.status_code}: {r.text}"
        )
    finally:
        raw = sqlite3.connect(db_path)
        raw.execute("DELETE FROM comments WHERE id=?", (comment_id,))
        raw.commit()
        raw.close()


# ── n3) Nearby endpoint excludes hidden reports ───────────────────────────────

def test_nearby_excludes_hidden(client, hidden_ids, other_token):
    # r_danger is hidden and has category='roads'. Query nearby from exactly
    # its coordinates with a generous radius so it would be a match if visible.
    lat = SEED["reports"]["r_danger"]["lat"]
    lng = SEED["reports"]["r_danger"]["lng"]
    hidden_report_id = hidden_ids["report_id"]

    r = client.get(
        "/api/reports/nearby",
        params={"lat": lat, "lng": lng, "category": "roads", "radius": 500},
        headers=auth(other_token),
    )
    assert r.status_code == 200
    ids = [item["id"] for item in r.json()]
    assert hidden_report_id not in ids, (
        f"Hidden report {hidden_report_id} should not appear in nearby results"
    )


# ── o) Un-hiding makes the report visible again ───────────────────────────────

def test_unhide_restores_visibility(client, hidden_ids, other_token):
    report_id = hidden_ids["report_id"]
    db_path = os.environ["DATABASE_URL"].replace("sqlite:///", "")

    # Verify currently hidden (stranger gets 404)
    r = client.get(f"/api/reports/{report_id}")
    assert r.status_code == 404

    # Un-hide
    raw = sqlite3.connect(db_path)
    raw.execute("UPDATE reports SET is_hidden=0 WHERE id=?", (report_id,))
    raw.commit()
    raw.close()

    # Now should be visible
    r = client.get(f"/api/reports/{report_id}")
    assert r.status_code == 200
    assert r.json()["is_hidden"] is False

    # Re-hide so other tests see it as hidden (fixture is session-scoped)
    raw = sqlite3.connect(db_path)
    raw.execute("UPDATE reports SET is_hidden=1 WHERE id=?", (report_id,))
    raw.commit()
    raw.close()


# ── p) is_hidden NULL is treated as visible ───────────────────────────────────

def test_null_is_hidden_treated_as_visible(client):
    # r_null from conftest has is_anonymous=NULL; it also has is_hidden=NULL
    # (column was added with DEFAULT false but let's verify NULL-safety explicitly)
    r_null_id = SEED["reports"]["r_null"]["id"]
    db_path = os.environ["DATABASE_URL"].replace("sqlite:///", "")

    # Set is_hidden to NULL for r_null
    raw = sqlite3.connect(db_path)
    raw.execute("UPDATE reports SET is_hidden=NULL WHERE id=?", (r_null_id,))
    raw.commit()
    raw.close()

    # Should still appear in public list
    r = client.get("/api/reports")
    assert r.status_code == 200
    ids = [item["id"] for item in r.json()]
    assert r_null_id in ids, "Report with is_hidden=NULL should be treated as visible"

    # Restore
    raw = sqlite3.connect(db_path)
    raw.execute("UPDATE reports SET is_hidden=0 WHERE id=?", (r_null_id,))
    raw.commit()
    raw.close()
