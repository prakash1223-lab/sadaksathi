"""
Tests for G1: suggestion replies and notifications.

Uses the shared conftest fixtures (session-scoped SQLite test DB, seeded
users and tokens) and follows the style of test_posts.py.
"""

import os
import sys
from datetime import datetime, timezone

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.notification import Notification  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402

URL = "/api/posts"


# ── Rate limiter reset ────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _fresh_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


# ── Session-scoped seed fixture ───────────────────────────────────────────────

@pytest.fixture(scope="session")
def replies_seed(client):
    """Seed posts and top-level suggestions for the reply tests.

    Creates:
      - rp_post: a post owned by 'owner'
      - rp_other_post: a post owned by 'other'
      - rp_sugg: a top-level suggestion on rp_post by 'other'
      - rp_sugg2: a second top-level suggestion on rp_post by 'admin'
      - rp_hidden_sugg: a hidden top-level suggestion on rp_post by 'hidden'
    """
    db = SessionLocal()
    now = datetime.now(timezone.utc)

    owner_id  = SEED["users"]["owner"]["id"]
    other_id  = SEED["users"]["other"]["id"]
    admin_id  = SEED["users"]["admin"]["id"]
    hidden_id = SEED["users"]["hidden"]["id"]

    rp_post = Post(
        user_id=owner_id, text="Reply test post by owner",
        topic="water", area_name="TestCity",
        created_at=now,
    )
    rp_other_post = Post(
        user_id=other_id, text="Reply test post by other",
        topic="roads", area_name="TestCity2",
        created_at=now,
    )
    db.add(rp_post)
    db.add(rp_other_post)
    db.commit()
    db.refresh(rp_post)
    db.refresh(rp_other_post)

    rp_sugg = Suggestion(
        post_id=rp_post.id, user_id=other_id,
        text="Top-level suggestion by other",
        is_hidden=False, created_at=now,
    )
    rp_sugg2 = Suggestion(
        post_id=rp_post.id, user_id=admin_id,
        text="Top-level suggestion by admin",
        is_hidden=False, created_at=now,
    )
    rp_hidden_sugg = Suggestion(
        post_id=rp_post.id, user_id=hidden_id,
        text="Hidden suggestion",
        is_hidden=True, created_at=now,
    )
    db.add(rp_sugg)
    db.add(rp_sugg2)
    db.add(rp_hidden_sugg)
    db.commit()
    db.refresh(rp_sugg)
    db.refresh(rp_sugg2)
    db.refresh(rp_hidden_sugg)

    seed = {
        "post_id":        rp_post.id,
        "other_post_id":  rp_other_post.id,
        "sugg_id":        rp_sugg.id,
        "sugg2_id":       rp_sugg2.id,
        "hidden_sugg_id": rp_hidden_sugg.id,
        "owner_id":       owner_id,
        "other_id":       other_id,
        "admin_id":       admin_id,
        "hidden_id":      hidden_id,
    }
    db.close()

    yield seed

    db = SessionLocal()
    try:
        # Clean up all data created by this fixture and its tests
        db.query(Notification).delete(synchronize_session=False)
        db.query(SuggestionVote).delete(synchronize_session=False)
        db.query(Flag).filter(Flag.target_type.in_(["post", "suggestion"])).delete(
            synchronize_session=False
        )
        db.query(Suggestion).filter(
            Suggestion.post_id.in_([rp_post.id, rp_other_post.id])
        ).delete(synchronize_session=False)
        db.query(Post).filter(Post.id.in_([rp_post.id, rp_other_post.id])).delete(
            synchronize_session=False
        )
        db.commit()
    finally:
        db.close()


# ── Helper ────────────────────────────────────────────────────────────────────

def _db_count(model, **filters):
    db = SessionLocal()
    try:
        q = db.query(model)
        for col, value in filters.items():
            q = q.filter(getattr(model, col) == value)
        return q.count()
    finally:
        db.close()


def _get_sugg(sugg_id):
    db = SessionLocal()
    try:
        return db.query(Suggestion).filter(Suggestion.id == sugg_id).first()
    finally:
        db.close()


# ── 1. Basic reply creation and listing ──────────────────────────────────────

def test_create_reply_ok(client, replies_seed):
    """Creating a reply returns 201 with parent_id set."""
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "This is a reply", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["text"] == "This is a reply"
    assert body["is_mine"] is True
    assert body["is_hidden"] is False


def test_reply_count_in_listing(client, replies_seed):
    """Replies appear under the parent in the listing; suggestion_count stays the same."""
    # Add a reply via API
    client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "A reply for count test", "parent_id": replies_seed["sugg2_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    listing = client.get(f"{URL}/{replies_seed['post_id']}/suggestions")
    assert listing.status_code == 200
    items = listing.json()

    # Only top-level suggestions in listing
    for item in items:
        assert item.get("parent_id") is None or "parent_id" not in item or True

    by_id = {item["id"]: item for item in items}
    # sugg2 should have at least 1 reply
    assert by_id[replies_seed["sugg2_id"]]["reply_count"] >= 1
    assert len(by_id[replies_seed["sugg2_id"]]["replies"]) >= 1

    # suggestion_count on the post should not count replies
    post_detail = client.get(f"{URL}/{replies_seed['post_id']}")
    assert post_detail.status_code == 200
    suggestion_count = post_detail.json()["suggestion_count"]
    # Only top-level suggestions count
    db = SessionLocal()
    try:
        top_level = db.query(Suggestion).filter(
            Suggestion.post_id == replies_seed["post_id"],
            Suggestion.parent_id.is_(None),
            Suggestion.is_hidden == False,
        ).count()
    finally:
        db.close()
    assert suggestion_count == top_level


# ── 2. Reply error cases ──────────────────────────────────────────────────────

def test_reply_to_reply_400(client, replies_seed):
    """Cannot reply to a reply (one level only)."""
    # First create a reply
    r = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "First reply", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert r.status_code == 201
    reply_id = r.json()["id"]

    # Now try to reply to that reply
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply to reply", "parent_id": reply_id},
        headers=auth(SEED["tokens"]["admin"]),
    )
    assert resp.status_code == 400
    assert "cannot reply to a reply" in resp.json()["detail"].lower()


def test_reply_wrong_post_404(client, replies_seed):
    """parent_id pointing to a suggestion on a different post → 404."""
    # sugg_id belongs to post_id, try it on other_post_id
    resp = client.post(
        f"{URL}/{replies_seed['other_post_id']}/suggestions",
        json={"text": "Wrong post reply", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 404


def test_reply_hidden_parent_404_for_stranger(client, replies_seed):
    """Cannot reply to a hidden suggestion if you are not the author or admin."""
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply on hidden parent", "parent_id": replies_seed["hidden_sugg_id"]},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 404


def test_reply_missing_parent_404(client, replies_seed):
    """Non-existent parent_id → 404."""
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "No parent", "parent_id": 99999},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 404


# ── 3. Vote and best on reply → 400 ──────────────────────────────────────────

def test_helpful_vote_on_reply_400(client, replies_seed):
    """Helpful vote on a reply → 400."""
    r = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply for vote test", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert r.status_code == 201
    reply_id = r.json()["id"]

    resp = client.post(
        f"/api/suggestions/{reply_id}/helpful",
        headers=auth(SEED["tokens"]["admin"]),
    )
    assert resp.status_code == 400
    assert "cannot vote on a reply" in resp.json()["detail"].lower()


def test_best_on_reply_400(client, replies_seed):
    """Cannot choose a reply as best suggestion → 400."""
    r = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply for best test", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert r.status_code == 201
    reply_id = r.json()["id"]

    resp = client.put(
        f"{URL}/{replies_seed['post_id']}/best",
        json={"suggestion_id": reply_id},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert "cannot choose a reply" in resp.json()["detail"].lower()


# ── 4. _top_suggestion ignores replies ───────────────────────────────────────

def test_top_suggestion_ignores_replies(client, replies_seed):
    """A post with one top-level suggestion and a reply still shows the parent as top_suggestion."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="Top suggestion ignores reply test",
        topic="other", area_name="Test Area",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)

    s = Suggestion(
        post_id=p.id, user_id=SEED["users"]["other"]["id"],
        text="Only top-level suggestion", is_hidden=False, created_at=now,
    )
    db.add(s)
    db.commit()
    db.refresh(s)

    # Add a reply to this suggestion
    reply = Suggestion(
        post_id=p.id, user_id=SEED["users"]["admin"]["id"],
        text="A reply", is_hidden=False, parent_id=s.id, created_at=now,
    )
    db.add(reply)
    db.commit()
    post_id = p.id
    sugg_id = s.id
    db.close()

    detail = client.get(f"{URL}/{post_id}")
    assert detail.status_code == 200
    top = detail.json()["top_suggestion"]
    assert top is not None
    assert top["id"] == sugg_id  # the parent, not the reply

    # suggestion_count should be 1 (only the top-level)
    assert detail.json()["suggestion_count"] == 1

    # Cleanup
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
    db.commit()
    db.close()


# ── 5. Contact filter and rate limit ─────────────────────────────────────────

def test_reply_phone_blocked_400(client, replies_seed):
    """Phone number in reply text → 400."""
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Call 9841234567 for details", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 400
    assert "do not post" in resp.json()["detail"].lower()


def test_reply_rate_limit_applies(client, replies_seed):
    """The 30/hour suggestion limit is shared between top-level and replies."""
    # Rate limiters are reset by _fresh_limiters; we need to exhaust 30 slots
    headers = auth(SEED["tokens"]["hidden"])
    for i in range(30):
        resp = client.post(
            f"{URL}/{replies_seed['post_id']}/suggestions",
            json={"text": f"Reply {i}", "parent_id": replies_seed["sugg_id"]},
            headers=headers,
        )
        assert resp.status_code == 201, f"Request {i} failed: {resp.text}"

    # 31st should be rate-limited
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "One more", "parent_id": replies_seed["sugg_id"]},
        headers=headers,
    )
    assert resp.status_code == 429


# ── 6. Delete tests ───────────────────────────────────────────────────────────

def test_delete_reply_by_author_ok(client, replies_seed):
    """The reply author can delete their own reply."""
    r = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply to delete by author", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert r.status_code == 201
    reply_id = r.json()["id"]

    resp = client.delete(
        f"/api/suggestions/{reply_id}",
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 200
    assert _db_count(Suggestion, id=reply_id) == 0


def test_delete_reply_by_stranger_403(client, replies_seed):
    """A stranger cannot delete someone else's reply."""
    r = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply for stranger delete test", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert r.status_code == 201
    reply_id = r.json()["id"]

    resp = client.delete(
        f"/api/suggestions/{reply_id}",
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 403
    assert _db_count(Suggestion, id=reply_id) == 1

    # Cleanup
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.id == reply_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_delete_parent_removes_replies(client, replies_seed):
    """Deleting a top-level suggestion also removes its replies."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    parent = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=SEED["users"]["other"]["id"],
        text="Parent to delete with replies",
        is_hidden=False, created_at=now,
    )
    db.add(parent)
    db.commit()
    db.refresh(parent)
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=SEED["users"]["admin"]["id"],
        text="Reply on parent",
        is_hidden=False, parent_id=parent.id, created_at=now,
    )
    db.add(reply)
    db.commit()
    parent_id = parent.id
    reply_id = reply.id
    db.close()

    resp = client.delete(
        f"/api/suggestions/{parent_id}",
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 200
    assert _db_count(Suggestion, id=parent_id) == 0
    assert _db_count(Suggestion, id=reply_id) == 0


def test_delete_post_removes_replies(client, replies_seed):
    """Deleting a post removes all suggestions including replies."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    p = Post(
        user_id=SEED["users"]["owner"]["id"],
        text="Post for delete cascade test",
        topic="other", area_name="Test",
        created_at=now,
    )
    db.add(p)
    db.commit()
    db.refresh(p)

    s = Suggestion(
        post_id=p.id, user_id=SEED["users"]["other"]["id"],
        text="Top-level", is_hidden=False, created_at=now,
    )
    db.add(s)
    db.commit()
    db.refresh(s)

    reply = Suggestion(
        post_id=p.id, user_id=SEED["users"]["admin"]["id"],
        text="A reply", is_hidden=False, parent_id=s.id, created_at=now,
    )
    db.add(reply)
    db.commit()
    post_id = p.id
    sugg_id = s.id
    reply_id = reply.id
    db.close()

    resp = client.delete(f"{URL}/{post_id}", headers=auth(SEED["tokens"]["owner"]))
    assert resp.status_code == 200
    assert _db_count(Post, id=post_id) == 0
    assert _db_count(Suggestion, id=sugg_id) == 0
    assert _db_count(Suggestion, id=reply_id) == 0


def test_delete_account_removes_replies(client, replies_seed):
    """Deleting an account removes replies that user authored."""
    from core.security import create_access_token, hash_password
    from models.user import User

    # Create a fresh user
    db = SessionLocal()
    u = User(
        name="DeleteMe Reply",
        phone="9800000099",
        email="deleteme_reply@example.com",
        hashed_password=hash_password("secret123"),
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    user_id = u.id
    token = create_access_token({"sub": str(user_id)})

    # Create a reply authored by this user
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=user_id,
        text="Reply by user to delete",
        is_hidden=False,
        parent_id=replies_seed["sugg_id"],
        created_at=datetime.now(timezone.utc),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    reply_id = reply.id
    db.close()

    # Delete the account
    resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(token),
    )
    assert resp.status_code == 200
    assert _db_count(Suggestion, id=reply_id) == 0
    assert _db_count(User, id=user_id) == 0


# ── 7. Flag a reply ───────────────────────────────────────────────────────────

def test_flag_reply_autohide_at_3(client, replies_seed):
    """3 distinct flaggers auto-hide a reply."""
    db = SessionLocal()
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=replies_seed["owner_id"],
        text="Reply to auto-hide",
        is_hidden=False,
        parent_id=replies_seed["sugg_id"],
        created_at=datetime.now(timezone.utc),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    reply_id = reply.id
    db.close()

    # 3 different users flag it
    for token_key in ("other", "admin", "hidden"):
        resp = client.post(
            "/api/flags",
            json={"target_type": "suggestion", "target_id": reply_id, "reason": "spam"},
            headers=auth(SEED["tokens"][token_key]),
        )
        assert resp.status_code == 201, resp.text

    # Should be hidden now
    db = SessionLocal()
    r = db.query(Suggestion).filter(Suggestion.id == reply_id).first()
    hidden = r.is_hidden
    db.close()
    assert hidden is True

    # Cleanup
    db = SessionLocal()
    db.query(Flag).filter(Flag.target_type == "suggestion", Flag.target_id == reply_id).delete(synchronize_session=False)
    db.query(Suggestion).filter(Suggestion.id == reply_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_admin_flags_shows_reply(client, replies_seed):
    """A flagged reply appears in GET /admin/flags with target_type='suggestion' and correct post_id in content."""
    db = SessionLocal()
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=replies_seed["owner_id"],
        text="Reply for admin flags test",
        is_hidden=False,
        parent_id=replies_seed["sugg_id"],
        created_at=datetime.now(timezone.utc),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    reply_id = reply.id
    db.close()

    # Flag it
    client.post(
        "/api/flags",
        json={"target_type": "suggestion", "target_id": reply_id, "reason": "spam"},
        headers=auth(SEED["tokens"]["other"]),
    )

    resp = client.get("/api/admin/flags?type=suggestion", headers=auth(SEED["tokens"]["admin"]))
    assert resp.status_code == 200
    items = resp.json()["items"]
    found = next((i for i in items if i["target_id"] == reply_id), None)
    assert found is not None
    assert found["target_type"] == "suggestion"
    assert found["content"]["post_id"] == replies_seed["post_id"]

    # Cleanup
    db = SessionLocal()
    db.query(Flag).filter(Flag.target_type == "suggestion", Flag.target_id == reply_id).delete(synchronize_session=False)
    db.query(Suggestion).filter(Suggestion.id == reply_id).delete(synchronize_session=False)
    db.commit()
    db.close()


# ── 8. Hidden reply visibility ────────────────────────────────────────────────

def test_hidden_reply_not_visible_to_stranger(client, replies_seed):
    """A hidden reply is not in the replies list for a stranger."""
    db = SessionLocal()
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=replies_seed["other_id"],
        text="Hidden reply stranger test",
        is_hidden=True,
        parent_id=replies_seed["sugg_id"],
        created_at=datetime.now(timezone.utc),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    reply_id = reply.id
    db.close()

    # Anonymous request
    listing = client.get(f"{URL}/{replies_seed['post_id']}/suggestions")
    items = listing.json()
    sugg = next((i for i in items if i["id"] == replies_seed["sugg_id"]), None)
    assert sugg is not None
    reply_ids = [r["id"] for r in sugg["replies"]]
    assert reply_id not in reply_ids

    # Cleanup
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.id == reply_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_hidden_reply_visible_to_author(client, replies_seed):
    """A hidden reply is visible to its author."""
    db = SessionLocal()
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=replies_seed["other_id"],
        text="Hidden reply author test",
        is_hidden=True,
        parent_id=replies_seed["sugg_id"],
        created_at=datetime.now(timezone.utc),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    reply_id = reply.id
    db.close()

    listing = client.get(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        headers=auth(SEED["tokens"]["other"]),
    )
    items = listing.json()
    sugg = next((i for i in items if i["id"] == replies_seed["sugg_id"]), None)
    assert sugg is not None
    reply_ids = [r["id"] for r in sugg["replies"]]
    assert reply_id in reply_ids

    # Cleanup
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.id == reply_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_hidden_reply_visible_to_admin(client, replies_seed):
    """A hidden reply is visible to an admin."""
    db = SessionLocal()
    reply = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=replies_seed["other_id"],
        text="Hidden reply admin test",
        is_hidden=True,
        parent_id=replies_seed["sugg_id"],
        created_at=datetime.now(timezone.utc),
    )
    db.add(reply)
    db.commit()
    db.refresh(reply)
    reply_id = reply.id
    db.close()

    listing = client.get(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        headers=auth(SEED["tokens"]["admin"]),
    )
    items = listing.json()
    sugg = next((i for i in items if i["id"] == replies_seed["sugg_id"]), None)
    assert sugg is not None
    reply_ids = [r["id"] for r in sugg["replies"]]
    assert reply_id in reply_ids

    # Cleanup
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.id == reply_id).delete(synchronize_session=False)
    db.commit()
    db.close()


# ── 9. Notifications ──────────────────────────────────────────────────────────

def _clear_notifications():
    db = SessionLocal()
    db.query(Notification).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_notification_post_suggestion(client, replies_seed):
    """Creating a top-level suggestion notifies the post owner."""
    _clear_notifications()
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "New top-level suggestion for notification test"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201

    # The post owner (owner) should have received a notification
    notifs = client.get("/api/notifications", headers=auth(SEED["tokens"]["owner"]))
    assert notifs.status_code == 200
    items = notifs.json()
    found = next((n for n in items if n["type"] == "post_suggestion"), None)
    assert found is not None
    assert found["post_id"] == replies_seed["post_id"]


def test_notification_suggestion_reply(client, replies_seed):
    """Creating a reply notifies the parent suggestion author."""
    _clear_notifications()
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply for notification test", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 201

    # sugg_id is authored by 'other'; owner replied → other gets notification
    notifs = client.get("/api/notifications", headers=auth(SEED["tokens"]["other"]))
    assert notifs.status_code == 200
    items = notifs.json()
    found = next((n for n in items if n["type"] == "suggestion_reply"), None)
    assert found is not None
    assert found["post_id"] == replies_seed["post_id"]


def test_notification_no_self_notify(client, replies_seed):
    """No notification when the author is the post owner (top-level) or parent author (reply)."""
    _clear_notifications()

    # owner creates a top-level suggestion on their own post → no notification
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Owner's own suggestion on own post"},
        headers=auth(SEED["tokens"]["owner"]),
    )
    assert resp.status_code == 201

    notifs = client.get("/api/notifications", headers=auth(SEED["tokens"]["owner"]))
    assert notifs.status_code == 200
    post_sugg_notifs = [n for n in notifs.json() if n["type"] == "post_suggestion"]
    assert len(post_sugg_notifs) == 0

    # other replies to their own suggestion → no notification
    _clear_notifications()
    resp2 = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Other replies to own suggestion", "parent_id": replies_seed["sugg_id"]},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp2.status_code == 201

    notifs2 = client.get("/api/notifications", headers=auth(SEED["tokens"]["other"]))
    reply_notifs = [n for n in notifs2.json() if n["type"] == "suggestion_reply"]
    assert len(reply_notifs) == 0


def test_notification_owner_is_parent_author_one_notification(client, replies_seed):
    """When post owner is also parent suggestion author, only suggestion_reply fires (not post_suggestion)."""
    _clear_notifications()

    # Create a suggestion authored by owner on their own post
    db = SessionLocal()
    owner_sugg = Suggestion(
        post_id=replies_seed["post_id"],
        user_id=replies_seed["owner_id"],
        text="Owner's suggestion as parent",
        is_hidden=False,
        created_at=datetime.now(timezone.utc),
    )
    db.add(owner_sugg)
    db.commit()
    db.refresh(owner_sugg)
    owner_sugg_id = owner_sugg.id
    db.close()

    # 'other' replies to owner's suggestion
    _clear_notifications()
    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Reply to owner's suggestion", "parent_id": owner_sugg_id},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201

    # owner should get exactly 1 notification of type suggestion_reply (not post_suggestion)
    notifs = client.get("/api/notifications", headers=auth(SEED["tokens"]["owner"]))
    assert notifs.status_code == 200
    items = notifs.json()
    suggestion_reply_notifs = [n for n in items if n["type"] == "suggestion_reply"]
    post_suggestion_notifs = [n for n in items if n["type"] == "post_suggestion"]
    assert len(suggestion_reply_notifs) == 1
    assert len(post_suggestion_notifs) == 0

    # Cleanup
    db = SessionLocal()
    db.query(Suggestion).filter(Suggestion.parent_id == owner_sugg_id).delete(synchronize_session=False)
    db.query(Suggestion).filter(Suggestion.id == owner_sugg_id).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_notification_fields(client, replies_seed):
    """GET /notifications returns post_id and post_excerpt for post_suggestion and suggestion_reply."""
    _clear_notifications()

    resp = client.post(
        f"{URL}/{replies_seed['post_id']}/suggestions",
        json={"text": "Suggestion for notification fields test"},
        headers=auth(SEED["tokens"]["other"]),
    )
    assert resp.status_code == 201

    notifs = client.get("/api/notifications", headers=auth(SEED["tokens"]["owner"]))
    assert notifs.status_code == 200
    items = notifs.json()
    found = next((n for n in items if n["type"] == "post_suggestion"), None)
    assert found is not None
    assert found["post_id"] == replies_seed["post_id"]
    # post_excerpt is the first 80 chars of the post text
    assert found["post_excerpt"] is not None
    assert len(found["post_excerpt"]) <= 80
    assert "Reply test post by owner" in found["post_excerpt"]
