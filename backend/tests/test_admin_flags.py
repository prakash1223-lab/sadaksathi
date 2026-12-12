"""
Tests for Moderation 3a: admin flag endpoints, auto-hide, and flag cleanup.

Uses the shared fixtures and SEED from conftest.py.
Different users are used for different flags to avoid the unique constraint.
Tokens for extra users are created with create_access_token({'sub': str(id)}).

IMPORTANT: Tests that mutate (hide/delete) entities MUST use freshly-created
data, not SEED entities, to avoid polluting the shared session-scoped DB.
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import create_access_token  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.comment import Comment  # noqa: E402
from models.report import Report  # noqa: E402
from models.user import User  # noqa: E402
from core.security import hash_password  # noqa: E402


FLAGS_URL = "/api/flags"
ADMIN_FLAGS_URL = "/api/admin/flags"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_extra_user(name, phone):
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@test.com",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _create_fresh_report(reporter_id, title="Fresh test report", is_anonymous=False):
    """Insert a report directly into the DB. Returns the report id.
    Pass is_anonymous=True to keep the report out of public counts/heatmap."""
    db = SessionLocal()
    try:
        r = Report(
            title=title,
            description="Created for moderation test",
            latitude=27.9999,
            longitude=85.9999,
            area_name="Test Area",
            severity="minor",
            status="pending",
            category="roads",
            subcategory="pothole",
            reporter_id=reporter_id,
            upvotes=0,
            is_anonymous=is_anonymous,
            is_hidden=False,
        )
        db.add(r)
        db.commit()
        db.refresh(r)
        return r.id
    finally:
        db.close()


def _get_comment(comment_id):
    db = SessionLocal()
    try:
        return db.query(Comment).filter(Comment.id == comment_id).first()
    finally:
        db.close()


def _get_report(report_id):
    db = SessionLocal()
    try:
        return db.query(Report).filter(Report.id == report_id).first()
    finally:
        db.close()


def _count_flags(target_type, target_id):
    db = SessionLocal()
    try:
        return db.query(Flag).filter(
            Flag.target_type == target_type,
            Flag.target_id == target_id,
        ).count()
    finally:
        db.close()


def _make_comment(client, report_id, token, content="Test comment for flags"):
    r = client.post(
        f"/api/reports/{report_id}/comments",
        json={"content": content},
        headers=auth(token),
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


# ── 1. Auth tests ─────────────────────────────────────────────────────────────

def test_get_flags_requires_login(client):
    resp = client.get(ADMIN_FLAGS_URL)
    assert resp.status_code == 401


def test_get_flags_requires_admin(client, other_token):
    resp = client.get(ADMIN_FLAGS_URL, headers=auth(other_token))
    assert resp.status_code == 403


def test_patch_flags_requires_login(client, seed):
    report_id = seed["reports"]["r_normal"]["id"]
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "dismiss"},
    )
    assert resp.status_code == 401


def test_patch_flags_requires_admin(client, other_token, seed):
    report_id = seed["reports"]["r_normal"]["id"]
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "dismiss"},
        headers=auth(other_token),
    )
    assert resp.status_code == 403


# ── 2. Auto-hide: 3 open flags hide a comment, 2 do not ──────────────────────

def test_auto_hide_comment_with_3_flags(client, seed):
    """3 distinct open flags on a comment → comment.is_hidden becomes True."""
    report_id = seed["reports"]["r_lb1"]["id"]

    # Create the comment as lbstar (owner), flag it from 3 different users
    comment_owner_token = create_access_token({"sub": str(seed["users"]["lbstar"]["id"])})
    comment_id = _make_comment(client, report_id, comment_owner_token, "Auto-hide test comment")

    uid2 = _create_extra_user("FlagUser AH1", "9811230001")
    uid3 = _create_extra_user("FlagUser AH2", "9811230002")
    uid4 = _create_extra_user("FlagUser AH3", "9811230003")
    t2 = create_access_token({"sub": str(uid2)})
    t3 = create_access_token({"sub": str(uid3)})
    t4 = create_access_token({"sub": str(uid4)})

    # 1st flag
    r1 = client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t2))
    assert r1.status_code == 201
    assert not _get_comment(comment_id).is_hidden

    # 2nd flag - still not hidden
    r2 = client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t3))
    assert r2.status_code == 201
    assert not _get_comment(comment_id).is_hidden

    # 3rd flag - now hidden
    r3 = client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "abuse"}, headers=auth(t4))
    assert r3.status_code == 201
    assert _get_comment(comment_id).is_hidden


def test_auto_hide_not_triggered_with_2_flags(client, seed):
    """2 flags on a comment → comment stays visible."""
    report_id = seed["reports"]["r_lb2"]["id"]
    owner_token = create_access_token({"sub": str(seed["users"]["lbstar"]["id"])})
    comment_id = _make_comment(client, report_id, owner_token, "2-flag test comment")

    uid_a = _create_extra_user("FlagUser 2A", "9811230010")
    uid_b = _create_extra_user("FlagUser 2B", "9811230011")
    ta = create_access_token({"sub": str(uid_a)})
    tb = create_access_token({"sub": str(uid_b)})

    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(ta))
    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(tb))

    assert not _get_comment(comment_id).is_hidden


# ── 3. Report flags do NOT auto-hide ─────────────────────────────────────────

def test_3_flags_on_report_do_not_hide(client, seed):
    """3 flags on a report → report.is_hidden stays False."""
    report_id = seed["reports"]["r_hidename"]["id"]

    uid1 = _create_extra_user("RepFlagger1", "9811230020")
    uid2 = _create_extra_user("RepFlagger2", "9811230021")
    uid3 = _create_extra_user("RepFlagger3", "9811230022")
    t1 = create_access_token({"sub": str(uid1)})
    t2 = create_access_token({"sub": str(uid2)})
    t3 = create_access_token({"sub": str(uid3)})

    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t1))
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t2))
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t3))

    assert not _get_report(report_id).is_hidden


# ── 4. Same user second flag → 409, cannot reach 3 alone ─────────────────────

def test_same_user_cannot_flag_twice(client, seed):
    """Same user flagging the same comment twice → 409 on the second attempt."""
    report_id = seed["reports"]["r_normal"]["id"]
    comment_owner_token = create_access_token({"sub": str(seed["users"]["owner"]["id"])})
    comment_id = _make_comment(client, report_id, comment_owner_token, "Duplicate flag test")

    uid = _create_extra_user("DupFlagger", "9811230030")
    t = create_access_token({"sub": str(uid)})

    r1 = client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t))
    assert r1.status_code == 201

    r2 = client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t))
    assert r2.status_code == 409


# ── 5. After restore, old flags don't count; 1 new flag does not re-hide ─────

def test_after_restore_old_flags_do_not_rehide(client, seed, admin_token):
    """After an admin restores a hidden comment, old flags are resolved.
    One new flag (open count=1) must NOT re-hide it."""
    report_id = seed["reports"]["r_lb1"]["id"]
    owner_token = create_access_token({"sub": str(seed["users"]["lbstar"]["id"])})
    comment_id = _make_comment(client, report_id, owner_token, "Restore test comment")

    # 3 flags to auto-hide
    ids = []
    for i, phone in enumerate(["9811230040", "9811230041", "9811230042"]):
        uid = _create_extra_user(f"RestoreFlagger{i}", phone)
        ids.append(uid)
    tokens = [create_access_token({"sub": str(uid)}) for uid in ids]
    for t in tokens:
        client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t))

    assert _get_comment(comment_id).is_hidden

    # Admin restores
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/comment/{comment_id}",
        json={"action": "restore"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert not _get_comment(comment_id).is_hidden

    # 1 new flag should NOT re-hide (only 1 open flag after restore)
    uid_new = _create_extra_user("PostRestoreFlagger", "9811230043")
    t_new = create_access_token({"sub": str(uid_new)})
    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t_new))

    assert not _get_comment(comment_id).is_hidden


# ── 6. GET groups by target: flag_count, reasons, flagger names, content ──────

def test_get_flags_groups_per_target(client, seed, admin_token):
    """GET /admin/flags returns groups with flag_count, reasons, flagger names, content fields."""
    report_id = seed["reports"]["r_minor"]["id"]
    owner_id = seed["users"]["other"]["id"]
    owner_token = create_access_token({"sub": str(owner_id)})
    comment_id = _make_comment(client, report_id, owner_token, "GET groups test comment")

    uid1 = _create_extra_user("GroupFlagger1", "9811230050")
    uid2 = _create_extra_user("GroupFlagger2", "9811230051")
    uid3 = _create_extra_user("GroupFlagger3", "9811230052")
    t1 = create_access_token({"sub": str(uid1)})
    t2 = create_access_token({"sub": str(uid2)})
    t3 = create_access_token({"sub": str(uid3)})

    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t1))
    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "abuse", "details": "Very rude"}, headers=auth(t2))
    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t3))

    resp = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    assert resp.status_code == 200
    data = resp.json()
    assert "items" in data
    assert "total" in data
    assert "open_total" in data

    # Find our comment group
    group = next(
        (item for item in data["items"]
         if item["target_type"] == "comment" and item["target_id"] == comment_id),
        None,
    )
    assert group is not None, f"Comment {comment_id} group not found in items"
    assert group["flag_count"] == 3
    # reasons aggregated
    reasons_map = {r["reason"]: r["count"] for r in group["reasons"]}
    assert reasons_map.get("spam") == 2
    assert reasons_map.get("abuse") == 1
    # flags list
    assert len(group["flags"]) == 3
    flagger_names = {f["flagger_name"] for f in group["flags"]}
    assert "GroupFlagger1" in flagger_names
    assert "GroupFlagger2" in flagger_names
    # comment content
    assert "text" in group["content"]
    assert "author_name" in group["content"]
    assert "report_id" in group["content"]
    # auto-hidden (3 open flags → comment was hidden)
    assert group["is_hidden"] is True
    assert group["hidden_automatically"] is True


# ── 7. GET status=done shows resolution/handler; type filter; pagination ──────

def test_get_flags_done_shows_resolution(client, seed, admin_token):
    """After an admin dismisses flags, GET status=done shows resolution and handled_by_name."""
    report_id = seed["reports"]["r_serious"]["id"]

    uid = _create_extra_user("DoneFlagger", "9811230060")
    t = create_access_token({"sub": str(uid)})
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "other"}, headers=auth(t))

    # Dismiss via admin
    client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )

    resp = client.get(f"{ADMIN_FLAGS_URL}?status=done", headers=auth(admin_token))
    assert resp.status_code == 200
    data = resp.json()
    group = next(
        (item for item in data["items"]
         if item["target_type"] == "report" and item["target_id"] == report_id),
        None,
    )
    assert group is not None
    assert group["resolution"] == "dismissed"
    assert group["handled_by_name"] is not None
    assert group["handled_at"] is not None


def test_get_flags_type_filter(client, seed, admin_token):
    """type=comment returns only comment groups; type=report returns only report groups."""
    resp_comment = client.get(f"{ADMIN_FLAGS_URL}?type=comment", headers=auth(admin_token))
    resp_report = client.get(f"{ADMIN_FLAGS_URL}?type=report", headers=auth(admin_token))
    assert resp_comment.status_code == 200
    assert resp_report.status_code == 200

    for item in resp_comment.json()["items"]:
        assert item["target_type"] == "comment"
    for item in resp_report.json()["items"]:
        assert item["target_type"] == "report"


def test_get_flags_pagination(client, seed, admin_token):
    """page and limit parameters work."""
    resp_p1 = client.get(f"{ADMIN_FLAGS_URL}?limit=1&page=1", headers=auth(admin_token))
    resp_p2 = client.get(f"{ADMIN_FLAGS_URL}?limit=1&page=2", headers=auth(admin_token))
    assert resp_p1.status_code == 200
    assert resp_p2.status_code == 200
    d1 = resp_p1.json()
    d2 = resp_p2.json()
    if d1["total"] >= 2:
        assert d1["items"] != d2["items"]
    assert len(d1["items"]) <= 1
    assert len(d2["items"]) <= 1


# ── 8. PATCH hide report → public 404, owner 200, flags resolution=hidden ─────
# Uses r_hidename (owned by 'hidden' user). Restores at end to avoid polluting
# state for other tests.

def test_hide_report_via_admin(client, seed, admin_token):
    """Admin hides a report → public sees 404, owner sees 200, flags resolved=hidden."""
    report_id = seed["reports"]["r_hidename"]["id"]
    report_owner_token = create_access_token({"sub": str(seed["users"]["hidden"]["id"])})

    uid = _create_extra_user("HideReporter", "9811230070")
    t = create_access_token({"sub": str(uid)})
    # Flag it (flagger is non-owner non-admin)
    flag_resp = client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t))
    # r_hidename may already have flags from earlier tests; either 201 or 409
    assert flag_resp.status_code in (201, 409)

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_hidden"] is True

    # Public can't see it
    pub_resp = client.get(f"/api/reports/{report_id}")
    assert pub_resp.status_code == 404

    # Owner can still see it
    owner_resp = client.get(f"/api/reports/{report_id}", headers=auth(report_owner_token))
    assert owner_resp.status_code == 200

    # Flags should be done with resolution hidden
    db = SessionLocal()
    try:
        flags = db.query(Flag).filter(
            Flag.target_type == "report",
            Flag.target_id == report_id,
            Flag.status == "done",
            Flag.resolution == "hidden",
        ).all()
        assert len(flags) >= 1
    finally:
        db.close()

    # Restore so other tests see this report as visible
    client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "restore"},
        headers=auth(admin_token),
    )


# ── 9. PATCH restore → visible again ─────────────────────────────────────────
# Uses r_lb1 (owned by lbstar). Restores at end.

def test_restore_report(client, seed, admin_token):
    """After hide, restore makes the report visible again."""
    report_id = seed["reports"]["r_lb1"]["id"]

    # Hide first
    client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert _get_report(report_id).is_hidden

    # Restore
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "restore"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_hidden"] is False
    assert not _get_report(report_id).is_hidden

    # Public can see it again
    pub_resp = client.get(f"/api/reports/{report_id}")
    assert pub_resp.status_code == 200


# ── 10. PATCH dismiss → flags done, target unchanged; dismiss on hidden → 400 ─
# dismiss on hidden uses a fresh hidden report to avoid polluting SEED.

def test_dismiss_flags(client, seed, admin_token):
    """Admin dismisses flags on a visible report → flags done, report still visible."""
    report_id = seed["reports"]["r_null"]["id"]

    uid = _create_extra_user("DismissFlagger", "9811230080")
    t = create_access_token({"sub": str(uid)})
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t))

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_hidden"] is False
    assert data["resolved_flags"] >= 1
    assert not _get_report(report_id).is_hidden


def test_dismiss_on_hidden_target_returns_400(client, seed, admin_token):
    """Trying to dismiss flags on a hidden target → 400."""
    # Use a fresh anonymous report owned by a fresh user.
    # Anonymous so it doesn't appear in public counts.
    # Admin can still hide/dismiss it via PATCH (no flagging needed).
    reporter_uid = _create_extra_user("FreshOwnerDismiss", "9811230085")
    report_id = _create_fresh_report(reporter_uid, "Dismiss-hidden test report", is_anonymous=True)

    client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "hide"},
        headers=auth(admin_token),
    )
    assert _get_report(report_id).is_hidden

    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 400
    assert "restore or hide" in resp.json()["detail"].lower() or "hidden" in resp.json()["detail"].lower()


# ── 11. Invalid action → 422; unknown target → 404 ───────────────────────────

def test_invalid_action_returns_422(client, seed, admin_token):
    report_id = seed["reports"]["r_normal"]["id"]
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/{report_id}",
        json={"action": "nuke"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 422


def test_unknown_target_returns_404(client, admin_token):
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/report/9999999",
        json={"action": "dismiss"},
        headers=auth(admin_token),
    )
    assert resp.status_code == 404


# ── 12. Delete account that flagged → 200, flags gone ────────────────────────

def test_delete_account_with_flags_works(client, seed):
    """A user who has flagged something can delete their account (no FK error)."""
    report_id = seed["reports"]["r_normal"]["id"]

    uid = _create_extra_user("DeleteFlaggingUser", "9811230090")
    t = create_access_token({"sub": str(uid)})

    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t))

    # Verify flag exists
    db = SessionLocal()
    try:
        flag = db.query(Flag).filter(
            Flag.flagger_id == uid,
            Flag.target_type == "report",
            Flag.target_id == report_id,
        ).first()
        assert flag is not None
    finally:
        db.close()

    # Delete account - httpx 0.28 delete() has no body parameter; use request()
    resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(t),
    )
    assert resp.status_code == 200

    # Flag should be gone
    db = SessionLocal()
    try:
        flag = db.query(Flag).filter(
            Flag.flagger_id == uid,
            Flag.target_type == "report",
            Flag.target_id == report_id,
        ).first()
        assert flag is None
    finally:
        db.close()


# ── 13. Delete flagged report → report + comment flags gone ──────────────────
# Uses a fresh report owned by a fresh user so SEED data is not affected.

def test_delete_flagged_report_removes_flags(client, seed):
    """When a flagged report (and its flagged comments) is deleted, all flags are removed."""
    # Create fresh owner user and fresh report
    owner_uid = _create_extra_user("FreshReportOwner", "9811230100")
    owner_tok = create_access_token({"sub": str(owner_uid)})
    report_id = _create_fresh_report(owner_uid, "Fresh report for deletion test")

    # Flag the fresh report
    uid_rf = _create_extra_user("ReportFlagDel1", "9811230103")
    t_rf = create_access_token({"sub": str(uid_rf)})
    client.post(FLAGS_URL, json={"target_type": "report", "target_id": report_id, "reason": "spam"}, headers=auth(t_rf))

    # Create a comment on the fresh report and flag the comment
    uid_co = _create_extra_user("CommentOwnerDel", "9811230104")
    t_co = create_access_token({"sub": str(uid_co)})
    comment_id = _make_comment(client, report_id, t_co, "Comment to be deleted with report")

    uid_cf = _create_extra_user("CommentFlagDel", "9811230105")
    t_cf = create_access_token({"sub": str(uid_cf)})
    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "abuse"}, headers=auth(t_cf))

    # Verify flags exist
    assert _count_flags("report", report_id) >= 1
    assert _count_flags("comment", comment_id) >= 1

    # Delete the report as owner
    resp = client.delete(f"/api/reports/{report_id}", headers=auth(owner_tok))
    assert resp.status_code == 200

    # All flags should be gone
    assert _count_flags("report", report_id) == 0
    assert _count_flags("comment", comment_id) == 0


# ── 14. Delete flagged comment → flags gone ───────────────────────────────────

def test_delete_flagged_comment_removes_flags(client, seed):
    """When a flagged comment is deleted, all its flags are removed."""
    report_id = seed["reports"]["r_normal"]["id"]

    uid_co = _create_extra_user("ComDelOwner", "9811230110")
    t_co = create_access_token({"sub": str(uid_co)})
    comment_id = _make_comment(client, report_id, t_co, "Comment to be deleted")

    uid_fl = _create_extra_user("ComDelFlagger", "9811230111")
    t_fl = create_access_token({"sub": str(uid_fl)})
    client.post(FLAGS_URL, json={"target_type": "comment", "target_id": comment_id, "reason": "spam"}, headers=auth(t_fl))

    assert _count_flags("comment", comment_id) >= 1

    # Delete the comment as its owner
    resp = client.delete(f"/api/comments/{comment_id}", headers=auth(t_co))
    assert resp.status_code == 200

    assert _count_flags("comment", comment_id) == 0


# ── 15. POST /flags response shape unchanged after auto-hide ─────────────────

def test_post_flags_response_unchanged_after_auto_hide(client, seed):
    """The POST /flags 201 response must always be just {'message': ...}
    even if the flag causes an auto-hide."""
    report_id = seed["reports"]["r_lb2"]["id"]
    comment_owner_token = create_access_token({"sub": str(seed["users"]["lbstar"]["id"])})
    comment_id = _make_comment(client, report_id, comment_owner_token, "Shape test comment")

    ids = []
    for i, phone in enumerate(["9811230120", "9811230121", "9811230122"]):
        uid = _create_extra_user(f"ShapeFlagger{i}", phone)
        ids.append(uid)
    tokens = [create_access_token({"sub": str(uid)}) for uid in ids]

    for i, t in enumerate(tokens):
        resp = client.post(
            FLAGS_URL,
            json={"target_type": "comment", "target_id": comment_id, "reason": "spam"},
            headers=auth(t),
        )
        assert resp.status_code == 201
        # Response must have exactly one key: "message"
        assert set(resp.json().keys()) == {"message"}
