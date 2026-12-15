"""
Tests for the community-posts feature (posts / suggestions / helpful votes).

Uses the shared conftest fixtures (session-scoped SQLite test DB, seeded
users and tokens) and follows the style of test_hidden.py / test_flags.py:
seeded rows are created directly in the test DB, hidden state is flipped via
raw sqlite where needed, and the photo storage runs in local-filesystem mode
(SUPABASE_URL is empty in conftest, so upload_photo writes to tests/uploads).
"""

import io
import os
import sys
from datetime import datetime, timedelta, timezone

import pytest
from unittest.mock import patch

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402

UPLOADS = os.path.join(BACKEND, "tests", "uploads")

URL = "/api/posts"


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _fresh_limiters():
    """Clear the in-memory rate-limit counters before every test in this module.

    The posts endpoints are limited to 5 posts/hour and 30 suggestions/hour
    per user; the module itself creates more than that through the API, so the
    counters are reset the same way the app resets them on restart.
    """
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


def _jpeg_bytes(color=(200, 30, 30)):
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (60, 40), color).save(buf, format="JPEG")
    return buf.getvalue()


@pytest.fixture(scope="session")
def posts_seed(client):
    """Seed community posts / suggestions / votes directly in the test DB.

    Returns a dict of ids used by the tests below. Teardown removes every
    row this feature owns (posts, suggestions, votes and post/suggestion
    flags), including rows created through the API by these tests.
    """
    db = SessionLocal()
    now = datetime.now(timezone.utc)

    owner_id = SEED["users"]["owner"]["id"]
    other_id = SEED["users"]["other"]["id"]
    admin_id = SEED["users"]["admin"]["id"]
    hidden_id = SEED["users"]["hidden"]["id"]

    def _post(user_id, text, topic, area, lat, lng, **kw):
        p = Post(
            user_id=user_id,
            text=text,
            topic=topic,
            area_name=area,
            latitude=lat,
            longitude=lng,
            created_at=kw.pop("created_at", now),
            **kw,
        )
        db.add(p)
        return p

    # Popular post: 2 visible suggestions + 3 helpful votes between them.
    p_pop = _post(owner_id, "No water supply in the mornings", "water",
                 "Chabahil, Kathmandu", 27.7000, 85.3000,
                 created_at=now - timedelta(hours=2))
    # Nearest to the (27.70, 85.30) reference point used by the nearby tests.
    p_near_a = _post(other_id, "Garbage not collected for a week", "garbage",
                     "Lagankhel, Lalitpur", 27.7050, 85.3050,
                     created_at=now - timedelta(hours=1))
    # Far from the reference point.
    p_near_b = _post(other_id, "Roads flooded after rain", "roads",
                     "Bhaktapur Durbar area", 27.7300, 85.3300,
                     created_at=now - timedelta(minutes=30))
    p_hidden = _post(owner_id, "Loud construction at night", "noise",
                     "Baneshwor, Kathmandu", None, None,
                     is_hidden=True,
                     created_at=now - timedelta(hours=3))
    p_solved = _post(owner_id, "Power cuts every evening", "electricity",
                     "Kalanki, Kathmandu", 27.7100, 85.2800,
                     is_solved=True, solved_at=now - timedelta(hours=1),
                     created_at=now - timedelta(hours=4))
    p_plain = _post(other_id, "Street lights broken on the alley", "safety",
                    "Patan, Lalitpur", 27.7120, 85.3120,
                    created_at=now - timedelta(hours=5))
    # Post by a user who hides their display name (privacy parity with comments).
    p_priv = _post(hidden_id, "Drainage blocked near the school", "garbage",
                   "Kirtipur, Kathmandu", 27.6800, 85.2800,
                   created_at=now - timedelta(hours=6))

    def _sugg(post, user_id, text, **kw):
        s = Suggestion(
            post_id=post.id,
            user_id=user_id,
            text=text,
            created_at=kw.pop("created_at", now),
            **kw,
        )
        db.add(s)
        return s

    db.commit()
    for p in (p_pop, p_near_a, p_near_b, p_hidden, p_solved, p_plain, p_priv):
        db.refresh(p)

    s1 = _sugg(p_pop, other_id, "Call the ward office tanker service.",
               created_at=now - timedelta(hours=1))
    s2 = _sugg(p_pop, admin_id, "Store night supply water in a tank.",
               created_at=now - timedelta(minutes=40))
    s_hidden = _sugg(p_pop, hidden_id, "Hidden suggestion for moderation tests.",
                     is_hidden=True,
                     created_at=now - timedelta(minutes=50))
    s3 = _sugg(p_near_b, hidden_id, "Clean the drainage before the monsoon.",
               created_at=now - timedelta(minutes=20))
    s_hpost = _sugg(p_hidden, other_id, "Suggestion on a hidden post.",
                    created_at=now - timedelta(minutes=10))

    db.commit()
    for s in (s1, s2, s_hidden, s3, s_hpost):
        db.refresh(s)

    def _vote(suggestion, user_id):
        db.add(SuggestionVote(suggestion_id=suggestion.id, user_id=user_id))

    _vote(s1, admin_id)
    _vote(s1, hidden_id)      # s1 → 2 votes
    _vote(s2, hidden_id)      # s2 → 1 vote
    _vote(s_hidden, other_id) # vote on a hidden suggestion
    _vote(s3, admin_id)       # s3 → 1 vote (fallback top_suggestion)

    p_pop.best_suggestion_id = s2.id
    db.commit()

    # Capture ids while the session is still open (commit expires instances).
    seed = {
        "p_pop": p_pop.id,
        "p_near_a": p_near_a.id,
        "p_near_b": p_near_b.id,
        "p_hidden": p_hidden.id,
        "p_solved": p_solved.id,
        "p_plain": p_plain.id,
        "p_priv": p_priv.id,
        "s1": s1.id,
        "s2": s2.id,
        "s_hidden": s_hidden.id,
        "s3": s3.id,
        "s_hpost": s_hpost.id,
        "owner_id": owner_id,
        "other_id": other_id,
        "admin_id": admin_id,
        "hidden_id": hidden_id,
    }
    db.close()

    yield seed

    # Teardown: remove every row this feature owns.
    db = SessionLocal()
    try:
        db.query(SuggestionVote).delete()
        db.query(Suggestion).delete()
        db.query(Post).delete()
        db.query(Flag).filter(Flag.target_type.in_(["post", "suggestion"])).delete(
            synchronize_session=False
        )
        db.commit()
    finally:
        db.close()


def _ids(items):
    return [item["id"] for item in items]


def _find(items, post_id):
    for item in items:
        if item["id"] == post_id:
            return item
    return None


def _db_count(model, **filters):
    db = SessionLocal()
    try:
        q = db.query(model)
        for col, value in filters.items():
            q = q.filter(getattr(model, col) == value)
        return q.count()
    finally:
        db.close()


# ── Create post ───────────────────────────────────────────────────────────────

def test_create_post_ok(client, owner_token):
    resp = client.post(
        URL,
        data={
            "text": "  Water tanker never comes here  ",
            "topic": " Water ",
            "area_name": "Thamel, Kathmandu",
            "latitude": "27.715",
            "longitude": "85.310",
        },
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["text"] == "Water tanker never comes here"
    assert body["topic"] == "water"
    assert body["area_name"] == "Thamel, Kathmandu"
    assert body["photo_urls"] == []
    assert body["author"]["name"] == "Ram D."       # owner display_name
    assert body["is_mine"] is True
    assert body["is_hidden"] is False
    assert body["is_solved"] is False
    assert body["suggestion_count"] == 0
    assert body["top_suggestion"] is None
    assert body["best_suggestion_id"] is None
    assert body["time_ago"]

    # Detail endpoint returns the same shape.
    detail = client.get(f"{URL}/{body['id']}")
    assert detail.status_code == 200
    assert detail.json()["id"] == body["id"]


def test_create_post_empty_text_400(client, owner_token):
    resp = client.post(
        URL,
        data={"text": "   ", "topic": "water", "area_name": "Thamel"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_create_post_501_chars_400(client, owner_token):
    resp = client.post(
        URL,
        data={"text": "a" * 501, "topic": "water", "area_name": "Thamel"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_create_post_bad_topic_400(client, owner_token):
    resp = client.post(
        URL,
        data={"text": "Something is wrong", "topic": "parties", "area_name": "Thamel"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_create_post_phone_blocked_400(client, owner_token):
    resp = client.post(
        URL,
        data={"text": "Call me at 9841234567 please", "topic": "water", "area_name": "Thamel"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == (
        "Please do not post phone numbers, links or email addresses."
    )


def test_create_post_link_blocked_400(client, owner_token):
    resp = client.post(
        URL,
        data={"text": "See https://example.com/a", "topic": "water", "area_name": "Thamel"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert "do not post" in resp.json()["detail"]


def test_create_post_area_phone_blocked_400(client, owner_token):
    resp = client.post(
        URL,
        data={"text": "Water issue", "topic": "water", "area_name": "ring 9841234567 now"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_create_post_requires_login_401(client):
    resp = client.post(
        URL,
        data={"text": "Water issue", "topic": "water", "area_name": "Thamel"},
    )
    assert resp.status_code == 401


def test_create_post_photos_ok(client, owner_token):
    files = [
        ("photos", ("1.jpg", _jpeg_bytes((200, 30, 30)), "image/jpeg")),
        ("photos", ("2.jpg", _jpeg_bytes((30, 30, 200)), "image/jpeg")),
    ]
    resp = client.post(
        URL,
        data={"text": "Photo proof of the leak", "topic": "water", "area_name": "Thamel"},
        files=files,
        headers=auth(owner_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert len(body["photo_urls"]) == 2
    for url in body["photo_urls"]:
        assert url.startswith("/uploads/")
        assert os.path.exists(os.path.join(UPLOADS, os.path.basename(url)))


def test_create_post_four_photos_400(client, owner_token):
    files = [
        ("photos", (f"{i}.jpg", _jpeg_bytes(), "image/jpeg")) for i in range(4)
    ]
    resp = client.post(
        URL,
        data={"text": "Too many photos", "topic": "water", "area_name": "Thamel"},
        files=files,
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_create_post_invalid_image_400(client, owner_token):
    files = [("photos", ("1.jpg", b"this is not an image", "image/jpeg"))]
    resp = client.post(
        URL,
        data={"text": "Bad image", "topic": "water", "area_name": "Thamel"},
        files=files,
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_create_post_upload_failure_502(client, owner_token):
    files = [("photos", ("1.jpg", _jpeg_bytes(), "image/jpeg"))]
    with patch("routes.posts.upload_photo", side_effect=RuntimeError("storage down")):
        resp = client.post(
            URL,
            data={"text": "Upload will fail", "topic": "water", "area_name": "Thamel"},
            files=files,
            headers=auth(owner_token),
        )
    assert resp.status_code == 502
    assert resp.json()["detail"] == (
        "Photo upload failed. Please try again or submit without a photo."
    )


def test_sixth_post_in_hour_is_limited_429(client):
    headers = auth(SEED["tokens"]["hidden"])
    for i in range(5):
        resp = client.post(
            URL,
            data={"text": f"Post number {i}", "topic": "other", "area_name": "Somewhere"},
            headers=headers,
        )
        assert resp.status_code == 201, resp.text
    sixth = client.post(
        URL,
        data={"text": "Sixth post", "topic": "other", "area_name": "Somewhere"},
        headers=headers,
    )
    assert sixth.status_code == 429


# ── List: sorts, filters, search ──────────────────────────────────────────────

def test_list_latest_order(client, posts_seed):
    resp = client.get(URL, params={"limit": 50})
    assert resp.status_code == 200
    ids = _ids(resp.json())
    # Seed order (newest → oldest): p_near_b, p_near_a, p_pop, p_hidden, p_solved, p_plain, p_priv
    assert ids.index(posts_seed["p_near_b"]) < ids.index(posts_seed["p_near_a"])
    assert ids.index(posts_seed["p_near_a"]) < ids.index(posts_seed["p_pop"])
    assert ids.index(posts_seed["p_pop"]) < ids.index(posts_seed["p_solved"])
    assert ids.index(posts_seed["p_solved"]) < ids.index(posts_seed["p_plain"])


def test_list_popular_order(client, posts_seed):
    resp = client.get(URL, params={"sort": "popular", "limit": 50})
    assert resp.status_code == 200
    ids = _ids(resp.json())
    # p_pop has 2 visible suggestions + 3 helpful votes; no other seed post
    # has both suggestions and votes.
    assert posts_seed["p_pop"] in ids
    assert ids.index(posts_seed["p_pop"]) < ids.index(posts_seed["p_near_b"])
    assert ids.index(posts_seed["p_pop"]) < ids.index(posts_seed["p_plain"])


def test_list_nearby_order(client, posts_seed):
    resp = client.get(URL, params={"sort": "nearby", "lat": 27.70, "lng": 85.30, "limit": 50})
    assert resp.status_code == 200
    ids = _ids(resp.json())
    assert ids.index(posts_seed["p_pop"]) < ids.index(posts_seed["p_near_a"])
    assert ids.index(posts_seed["p_near_a"]) < ids.index(posts_seed["p_near_b"])


def test_list_nearby_without_lat_lng_falls_back_to_latest(client, posts_seed):
    resp = client.get(URL, params={"sort": "nearby", "limit": 50})
    assert resp.status_code == 200
    ids = _ids(resp.json())
    assert ids.index(posts_seed["p_near_b"]) < ids.index(posts_seed["p_near_a"])
    assert ids.index(posts_seed["p_near_a"]) < ids.index(posts_seed["p_pop"])


def test_list_topic_filter(client, posts_seed):
    resp = client.get(URL, params={"topic": "water", "limit": 50})
    assert resp.status_code == 200
    items = resp.json()
    assert posts_seed["p_pop"] in _ids(items)
    for item in items:
        assert item["topic"] == "water"
    assert posts_seed["p_plain"] not in _ids(items)


def test_list_search_in_text(client, posts_seed):
    resp = client.get(URL, params={"q": "water supply"})
    assert resp.status_code == 200
    ids = _ids(resp.json())
    assert posts_seed["p_pop"] in ids
    assert posts_seed["p_plain"] not in ids


def test_list_search_in_area_name(client, posts_seed):
    resp = client.get(URL, params={"q": "Lagankhel"})
    assert resp.status_code == 200
    ids = _ids(resp.json())
    assert posts_seed["p_near_a"] in ids
    assert posts_seed["p_pop"] not in ids


def test_list_solved_filter(client, posts_seed):
    solved = client.get(URL, params={"solved": "true", "limit": 50})
    assert solved.status_code == 200
    solved_ids = _ids(solved.json())
    assert posts_seed["p_solved"] in solved_ids
    assert posts_seed["p_pop"] not in solved_ids

    unsolved = client.get(URL, params={"solved": "false", "limit": 50})
    assert unsolved.status_code == 200
    unsolved_ids = _ids(unsolved.json())
    assert posts_seed["p_pop"] in unsolved_ids
    assert posts_seed["p_solved"] not in unsolved_ids


def test_list_limit_param(client, posts_seed):
    resp = client.get(URL, params={"limit": 2})
    assert resp.status_code == 200
    assert len(resp.json()) == 2


def test_list_author_privacy_same_as_comments(client, posts_seed):
    resp = client.get(URL, params={"q": "Drainage blocked"})
    assert resp.status_code == 200
    items = resp.json()
    assert items, "expected the privacy-check post in the list"
    item = _find(items, posts_seed["p_priv"])
    assert item is not None
    # 'hidden' user has privacy_show_name=False → labelled like comments.
    assert item["author"]["name"] == "A citizen"
    assert item["author"]["avatar_initials"]


# ── Hidden post rules ─────────────────────────────────────────────────────────

def test_hidden_post_not_in_public_list(client, posts_seed):
    resp = client.get(URL, params={"limit": 50})
    assert resp.status_code == 200
    assert posts_seed["p_hidden"] not in _ids(resp.json())


def test_hidden_post_404_for_stranger(client, posts_seed, other_token):
    resp = client.get(f"{URL}/{posts_seed['p_hidden']}", headers=auth(other_token))
    assert resp.status_code == 404


def test_hidden_post_404_for_anonymous_visitor(client, posts_seed):
    resp = client.get(f"{URL}/{posts_seed['p_hidden']}")
    assert resp.status_code == 404


def test_hidden_post_visible_to_owner(client, posts_seed, owner_token):
    resp = client.get(f"{URL}/{posts_seed['p_hidden']}", headers=auth(owner_token))
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == posts_seed["p_hidden"]
    assert body["is_hidden"] is True
    assert body["is_mine"] is True


def test_hidden_post_visible_to_admin(client, posts_seed, admin_token):
    resp = client.get(f"{URL}/{posts_seed['p_hidden']}", headers=auth(admin_token))
    assert resp.status_code == 200
    assert resp.json()["is_hidden"] is True


def test_hidden_post_in_owner_list(client, posts_seed, owner_token):
    resp = client.get(URL, params={"limit": 50}, headers=auth(owner_token))
    assert resp.status_code == 200
    item = _find(resp.json(), posts_seed["p_hidden"])
    assert item is not None
    assert item["is_mine"] is True


def test_hidden_post_in_admin_list(client, posts_seed, admin_token):
    resp = client.get(URL, params={"limit": 50}, headers=auth(admin_token))
    assert resp.status_code == 200
    assert posts_seed["p_hidden"] in _ids(resp.json())


# ── Suggestions: create and list ───────────────────────────────────────────────

def test_suggestion_create_ok(client, posts_seed, other_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "  Ask the committee for a shared tanker  "},
        headers=auth(other_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["text"] == "Ask the committee for a shared tanker"
    assert body["is_mine"] is True
    assert body["helpful_count"] == 0
    assert body["i_voted"] is False
    assert body["is_best"] is False
    assert body["is_hidden"] is False


def test_suggestion_poster_may_reply(client, posts_seed, owner_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "I will try the tank suggestion"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 201


def test_suggestion_create_on_hidden_post_stranger_404(client, posts_seed, other_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_hidden']}/suggestions",
        json={"text": "Replying to a hidden post"},
        headers=auth(other_token),
    )
    assert resp.status_code == 404


def test_suggestion_create_on_hidden_post_owner_201(client, posts_seed, owner_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_hidden']}/suggestions",
        json={"text": "Owner reply on own hidden post"},
        headers=auth(owner_token),
    )
    assert resp.status_code == 201


def test_suggestion_create_empty_text_400(client, posts_seed, other_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "   "},
        headers=auth(other_token),
    )
    assert resp.status_code == 400


def test_suggestion_create_too_long_422(client, posts_seed, other_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "a" * 501},
        headers=auth(other_token),
    )
    assert resp.status_code == 422


def test_suggestion_create_phone_blocked_400(client, posts_seed, other_token):
    resp = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "Call 9841234567 for help"},
        headers=auth(other_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == (
        "Please do not post phone numbers, links or email addresses."
    )


def test_suggestion_create_requires_login_401(client, posts_seed):
    resp = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "Anonymous reply"},
    )
    assert resp.status_code == 401


def test_suggestions_list_helpful_sort(client, posts_seed):
    resp = client.get(f"{URL}/{posts_seed['p_pop']}/suggestions")
    assert resp.status_code == 200
    items = resp.json()
    ids = _ids(items)
    # Stranger: hidden suggestion excluded; s1 (2 votes) before s2 (1 vote).
    assert posts_seed["s_hidden"] not in ids
    assert ids.index(posts_seed["s1"]) < ids.index(posts_seed["s2"])
    by_id = {item["id"]: item for item in items}
    assert by_id[posts_seed["s1"]]["helpful_count"] == 2
    assert by_id[posts_seed["s2"]]["helpful_count"] == 1
    assert by_id[posts_seed["s1"]]["i_voted"] is False
    assert by_id[posts_seed["s1"]]["is_best"] is False
    assert by_id[posts_seed["s2"]]["is_best"] is True


def test_suggestions_list_newest_sort(client, posts_seed):
    resp = client.get(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        params={"sort": "newest"},
    )
    assert resp.status_code == 200
    ids = _ids(resp.json())
    assert ids.index(posts_seed["s2"]) < ids.index(posts_seed["s1"])


def test_suggestions_list_hidden_visible_to_author_and_admin(
    client, posts_seed, admin_token
):
    for token in (SEED["tokens"]["hidden"], admin_token):
        resp = client.get(
            f"{URL}/{posts_seed['p_pop']}/suggestions",
            headers=auth(token),
        )
        assert resp.status_code == 200
        by_id = {item["id"]: item for item in resp.json()}
        assert posts_seed["s_hidden"] in by_id
        assert by_id[posts_seed["s_hidden"]]["is_hidden"] is True


def test_suggestions_list_hidden_post_404_for_stranger(client, posts_seed, other_token):
    resp = client.get(
        f"{URL}/{posts_seed['p_hidden']}/suggestions",
        headers=auth(other_token),
    )
    assert resp.status_code == 404


def test_suggestions_list_hidden_post_ok_for_owner(client, posts_seed, owner_token):
    resp = client.get(
        f"{URL}/{posts_seed['p_hidden']}/suggestions",
        headers=auth(owner_token),
    )
    assert resp.status_code == 200
    assert posts_seed["s_hpost"] in _ids(resp.json())


# ── Helpful votes ─────────────────────────────────────────────────────────────

def test_helpful_vote_ok(client, posts_seed, owner_token):
    resp = client.post(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"helpful_count": 3, "i_voted": True}

    listing = client.get(f"{URL}/{posts_seed['p_pop']}/suggestions", headers=auth(owner_token))
    by_id = {item["id"]: item for item in listing.json()}
    assert by_id[posts_seed["s1"]]["helpful_count"] == 3
    assert by_id[posts_seed["s1"]]["i_voted"] is True


def test_helpful_vote_own_suggestion_400(client, posts_seed, other_token):
    # s1 is authored by 'other'
    resp = client.post(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(other_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "You cannot vote on your own suggestion."


def test_helpful_vote_double_409(client, posts_seed, owner_token):
    # Drop any vote an earlier test may have left behind, then vote twice.
    cleanup = client.delete(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    assert cleanup.status_code in (200, 404)
    first = client.post(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    assert first.status_code == 200
    second = client.post(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    assert second.status_code == 409


def test_helpful_vote_remove(client, posts_seed, owner_token):
    client.post(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    resp = client.delete(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    assert resp.status_code == 200
    assert resp.json() == {"helpful_count": 2, "i_voted": False}


def test_helpful_vote_remove_without_vote_404(client, posts_seed, owner_token):
    resp = client.delete(
        f"/api/suggestions/{posts_seed['s1']}/helpful",
        headers=auth(owner_token),
    )
    assert resp.status_code == 404


def test_helpful_vote_hidden_suggestion_404(client, posts_seed, other_token):
    resp = client.post(
        f"/api/suggestions/{posts_seed['s_hidden']}/helpful",
        headers=auth(other_token),
    )
    assert resp.status_code == 404


def test_helpful_vote_suggestion_on_hidden_post_404(client, posts_seed, other_token):
    resp = client.post(
        f"/api/suggestions/{posts_seed['s_hpost']}/helpful",
        headers=auth(other_token),
    )
    assert resp.status_code == 404


def test_helpful_vote_requires_login_401(client, posts_seed):
    resp = client.post(f"/api/suggestions/{posts_seed['s1']}/helpful")
    assert resp.status_code == 401


# ── Best suggestion ───────────────────────────────────────────────────────────

def test_best_owner_ok(client, posts_seed, owner_token):
    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": posts_seed["s1"]},
        headers=auth(owner_token),
    )
    assert resp.status_code == 200
    assert resp.json() == {"best_suggestion_id": posts_seed["s1"]}

    detail = client.get(f"{URL}/{posts_seed['p_pop']}")
    assert detail.json()["best_suggestion_id"] == posts_seed["s1"]
    top = detail.json()["top_suggestion"]
    assert top["id"] == posts_seed["s1"]
    assert top["is_best"] is True

    listing = client.get(f"{URL}/{posts_seed['p_pop']}/suggestions")
    by_id = {item["id"]: item for item in listing.json()}
    assert by_id[posts_seed["s1"]]["is_best"] is True


def test_best_non_owner_403(client, posts_seed, other_token, admin_token):
    for token in (other_token, admin_token):
        resp = client.put(
            f"{URL}/{posts_seed['p_pop']}/best",
            json={"suggestion_id": posts_seed["s1"]},
            headers=auth(token),
        )
        assert resp.status_code == 403


def test_best_own_suggestion_400(client, posts_seed, owner_token):
    own = client.post(
        f"{URL}/{posts_seed['p_pop']}/suggestions",
        json={"text": "Owner authored suggestion"},
        headers=auth(owner_token),
    )
    assert own.status_code == 201
    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": own.json()["id"]},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "You cannot choose your own suggestion."


def test_best_other_post_suggestion_400(client, posts_seed, owner_token):
    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": posts_seed["s3"]},  # belongs to p_near_b
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_best_hidden_suggestion_400(client, posts_seed, owner_token):
    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": posts_seed["s_hidden"]},
        headers=auth(owner_token),
    )
    assert resp.status_code == 400


def test_best_null_removes(client, posts_seed, owner_token):
    set_resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": posts_seed["s1"]},
        headers=auth(owner_token),
    )
    assert set_resp.status_code == 200
    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": None},
        headers=auth(owner_token),
    )
    assert resp.status_code == 200
    assert resp.json() == {"best_suggestion_id": None}
    assert client.get(f"{URL}/{posts_seed['p_pop']}").json()["best_suggestion_id"] is None


# ── Solved ────────────────────────────────────────────────────────────────────

def test_solved_owner_ok(client, posts_seed, owner_token):
    resp = client.put(
        f"{URL}/{posts_seed['p_plain']}/solved",
        json={"solved": True},
        headers=auth(owner_token),
    )
    assert resp.status_code == 403  # p_plain belongs to 'other'

    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/solved",
        json={"solved": True},
        headers=auth(owner_token),
    )
    assert resp.status_code == 200
    assert resp.json() == {"is_solved": True}

    detail = client.get(f"{URL}/{posts_seed['p_pop']}")
    assert detail.json()["is_solved"] is True

    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/solved",
        json={"solved": False},
        headers=auth(owner_token),
    )
    assert resp.status_code == 200
    assert resp.json() == {"is_solved": False}
    assert client.get(f"{URL}/{posts_seed['p_pop']}").json()["is_solved"] is False


def test_solved_non_owner_403(client, posts_seed, other_token):
    resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/solved",
        json={"solved": True},
        headers=auth(other_token),
    )
    assert resp.status_code == 403


# ── top_suggestion and suggestion_count ────────────────────────────────────────

def test_top_suggestion_best_marker(client, posts_seed, owner_token):
    # Earlier best-endpoint tests null the pointer; restore the seeded choice.
    set_resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": posts_seed["s2"]},
        headers=auth(owner_token),
    )
    assert set_resp.status_code == 200

    detail = client.get(f"{URL}/{posts_seed['p_pop']}")
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == posts_seed["s2"]      # chosen best wins
    assert top["is_best"] is True
    assert top["is_latest"] is False
    assert top["helpful_count"] == 1
    assert top["text"]
    assert top["author_name"]


def test_top_suggestion_most_helpful_fallback(client, posts_seed):
    detail = client.get(f"{URL}/{posts_seed['p_near_b']}")
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == posts_seed["s3"]      # s3 has 1 vote, no chosen best
    assert top["is_best"] is False
    assert top["is_latest"] is False


def test_top_suggestion_null_without_votes(client, posts_seed):
    # p_plain has no suggestions at all — still null
    detail = client.get(f"{URL}/{posts_seed['p_plain']}")
    assert detail.status_code == 200
    assert detail.json()["top_suggestion"] is None


def test_suggestion_count_ignores_hidden(client, posts_seed):
    resp = client.get(URL, params={"topic": "water", "limit": 50})
    item = _find(resp.json(), posts_seed["p_pop"])
    assert item is not None
    # Hidden suggestions are excluded; API-created suggestions on this post
    # from earlier tests are included, so compare with the visible DB rows.
    expected = _db_count(Suggestion, post_id=posts_seed["p_pop"], is_hidden=False)
    assert item["suggestion_count"] == expected
    assert expected >= 2  # s1 + s2 at minimum


# ── is_latest fallback ────────────────────────────────────────────────────────

def test_top_suggestion_is_latest_one_unvoted(client, owner_token):
    """Post with one unvoted suggestion → top_suggestion is that suggestion, is_latest True."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="is_latest test: one unvoted",
        topic="other",
        area_name="Test Area",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    s = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["other"]["id"],
        text="Only suggestion, no votes",
        created_at=now,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    post_id = p.id
    db.close()

    detail = client.get(f"{URL}/{post_id}")
    assert detail.status_code == 200
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == s.id
    assert top["is_latest"] is True
    assert top["is_best"] is False
    assert top["helpful_count"] == 0

    # Clean up
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_top_suggestion_is_latest_two_unvoted_picks_newer(client, owner_token):
    """Two unvoted suggestions → the newer one is returned with is_latest True."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="is_latest test: two unvoted",
        topic="other",
        area_name="Test Area",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    older = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["other"]["id"],
        text="Older suggestion",
        created_at=now - timedelta(hours=1),
    )
    newer = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["admin"]["id"],
        text="Newer suggestion",
        created_at=now,
    )
    db.add(older)
    db.add(newer)
    db.commit()
    db.refresh(older)
    db.refresh(newer)
    post_id = p.id
    newer_id = newer.id
    db.close()

    detail = client.get(f"{URL}/{post_id}")
    assert detail.status_code == 200
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == newer_id
    assert top["is_latest"] is True
    assert top["is_best"] is False

    # Clean up
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_top_suggestion_voted_beats_newer_unvoted(client, owner_token, admin_token):
    """One voted and one newer unvoted → voted wins, is_latest False."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="is_latest test: voted beats newer",
        topic="other",
        area_name="Test Area",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    voted_sugg = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["other"]["id"],
        text="Older but has a vote",
        created_at=now - timedelta(hours=1),
    )
    newer_sugg = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["admin"]["id"],
        text="Newer but no votes",
        created_at=now,
    )
    db.add(voted_sugg)
    db.add(newer_sugg)
    db.commit()
    db.refresh(voted_sugg)
    db.refresh(newer_sugg)
    # Vote on the older one
    db.add(SuggestionVote(suggestion_id=voted_sugg.id, user_id=SEED["users"]["owner"]["id"]))
    db.commit()
    post_id = p.id
    voted_id = voted_sugg.id
    voted_sugg_id = voted_sugg.id
    newer_sugg_id = newer_sugg.id
    db.close()

    detail = client.get(f"{URL}/{post_id}")
    assert detail.status_code == 200
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == voted_id
    assert top["is_latest"] is False
    assert top["is_best"] is False
    assert top["helpful_count"] == 1

    # Clean up
    db = SessionLocal()
    db.query(SuggestionVote).filter(SuggestionVote.suggestion_id.in_([voted_sugg_id, newer_sugg_id])).delete(synchronize_session=False)
    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_top_suggestion_best_chosen_is_latest_false(client, owner_token):
    """Chosen best suggestion → is_latest False."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="is_latest test: best chosen",
        topic="other",
        area_name="Test Area",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    s = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["other"]["id"],
        text="Chosen as best, no votes",
        created_at=now,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    p.best_suggestion_id = s.id
    db.commit()
    post_id = p.id
    sugg_id = s.id
    db.close()

    detail = client.get(f"{URL}/{post_id}")
    assert detail.status_code == 200
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == sugg_id
    assert top["is_best"] is True
    assert top["is_latest"] is False

    # Clean up
    db = SessionLocal()
    p2 = db.query(Post).filter(Post.id == post_id).first()
    if p2:
        p2.best_suggestion_id = None
        db.commit()
    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_top_suggestion_hidden_only_null_for_stranger(client):
    """Only a hidden suggestion → null for a stranger."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="is_latest test: hidden only",
        topic="other",
        area_name="Test Area",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    s = Suggestion(
        post_id=p.id,
        user_id=SEED["users"]["other"]["id"],
        text="Hidden suggestion",
        created_at=now,
        is_hidden=True,
    )
    db.add(s)
    db.commit()
    post_id = p.id
    db.close()

    detail = client.get(f"{URL}/{post_id}")
    assert detail.status_code == 200
    assert detail.json()["top_suggestion"] is None

    # Clean up
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
    db.commit()
    db.close()


# ── Deletes ────────────────────────────────────────────────────────────────────

def test_delete_post_by_stranger_403(client, posts_seed, owner_token):
    resp = client.delete(
        f"{URL}/{posts_seed['p_near_b']}",   # owned by 'other'
        headers=auth(owner_token),
    )
    assert resp.status_code == 403


def test_delete_post_cascades_suggestions_votes_flags(client, owner_token, admin_token, other_token):
    post_resp = client.post(
        URL,
        data={"text": "Post to delete", "topic": "other", "area_name": "Nowhere"},
        headers=auth(owner_token),
    )
    assert post_resp.status_code == 201
    post_id = post_resp.json()["id"]

    sugg_resp = client.post(
        f"{URL}/{post_id}/suggestions",
        json={"text": "Suggestion to delete"},
        headers=auth(other_token),
    )
    assert sugg_resp.status_code == 201
    suggestion_id = sugg_resp.json()["id"]

    vote_resp = client.post(
        f"/api/suggestions/{suggestion_id}/helpful",
        headers=auth(admin_token),
    )
    assert vote_resp.status_code == 200

    # Flags pointing at the post and the suggestion (as A2 moderation will).
    db = SessionLocal()
    try:
        db.add(Flag(target_type="post", target_id=post_id,
                    flagger_id=SEED["users"]["other"]["id"], reason="spam"))
        db.add(Flag(target_type="suggestion", target_id=suggestion_id,
                    flagger_id=SEED["users"]["admin"]["id"], reason="abuse"))
        db.commit()
    finally:
        db.close()

    resp = client.delete(f"{URL}/{post_id}", headers=auth(owner_token))
    assert resp.status_code == 200

    assert _db_count(Post, id=post_id) == 0
    assert _db_count(Suggestion, post_id=post_id) == 0
    assert _db_count(SuggestionVote, suggestion_id=suggestion_id) == 0
    assert _db_count(Flag, target_type="post", target_id=post_id) == 0
    assert _db_count(Flag, target_type="suggestion", target_id=suggestion_id) == 0


def test_delete_suggestion_clears_best_and_votes(client, posts_seed, owner_token):
    set_resp = client.put(
        f"{URL}/{posts_seed['p_pop']}/best",
        json={"suggestion_id": posts_seed["s1"]},
        headers=auth(owner_token),
    )
    assert set_resp.status_code == 200

    resp = client.delete(
        f"/api/suggestions/{posts_seed['s1']}",
        headers=auth(SEED["tokens"]["other"]),  # s1 authored by 'other'
    )
    assert resp.status_code == 200

    assert _db_count(Suggestion, id=posts_seed["s1"]) == 0
    assert _db_count(SuggestionVote, suggestion_id=posts_seed["s1"]) == 0
    assert _db_count(Flag, target_type="suggestion", target_id=posts_seed["s1"]) == 0
    assert client.get(f"{URL}/{posts_seed['p_pop']}").json()["best_suggestion_id"] is None


def test_delete_suggestion_by_stranger_403(client, posts_seed, owner_token):
    resp = client.delete(
        f"/api/suggestions/{posts_seed['s2']}",   # authored by admin
        headers=auth(owner_token),
    )
    assert resp.status_code == 403


def test_delete_suggestion_by_admin(client, posts_seed, admin_token):
    resp = client.delete(
        f"/api/suggestions/{posts_seed['s_hpost']}",
        headers=auth(admin_token),
    )
    assert resp.status_code == 200
    assert _db_count(Suggestion, id=posts_seed["s_hpost"]) == 0
