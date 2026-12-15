"""
Tests for G1b: notification cleanup when a post is deleted.

Covers:
- delete_post removes post_suggestion notifications
- delete_post removes suggestion_reply notifications for other users
- delete_account removes other users' notifications pointing at the owner's posts
- Admin hide keeps notifications intact
- Dead notification rows (post already gone) are skipped by GET /notifications
  and not counted by /notifications/unread-count
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.notification import Notification  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.user import User  # noqa: E402

POSTS_URL = "/api/posts"
NOTIFS_URL = "/api/notifications"
ADMIN_FLAGS_URL = "/api/admin/flags"


# ── Rate-limiter reset ────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _fresh_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name, phone):
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@nc.test",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _tok(user_id):
    return create_access_token({"sub": str(user_id)})


def _create_post(user_id, text="Test post for NC", topic="water", area_name="NC City"):
    db = SessionLocal()
    try:
        p = Post(
            user_id=user_id,
            text=text,
            topic=topic,
            area_name=area_name,
            is_hidden=False,
        )
        db.add(p)
        db.commit()
        db.refresh(p)
        return p.id
    finally:
        db.close()


def _create_notification(user_id, type_, message, post_id):
    db = SessionLocal()
    try:
        n = Notification(
            user_id=user_id,
            type=type_,
            message=message,
            post_id=post_id,
        )
        db.add(n)
        db.commit()
        db.refresh(n)
        return n.id
    finally:
        db.close()


def _count_notifications(**filters):
    db = SessionLocal()
    try:
        q = db.query(Notification)
        for col, val in filters.items():
            q = q.filter(getattr(Notification, col) == val)
        return q.count()
    finally:
        db.close()


# ── 1. delete_post removes post_suggestion notifications ─────────────────────

def test_delete_post_removes_post_suggestion_notification(client):
    """Owner deletes a post that has a post_suggestion notification → notification row is gone."""
    owner_id = _create_user("NC Owner1", "9830000001")
    suggester_id = _create_user("NC Suggester1", "9830000002")

    post_id = _create_post(owner_id, text="Post with suggestion notification")

    # Create a post_suggestion notification pointing at this post
    notif_id = _create_notification(
        owner_id, "post_suggestion", "Someone suggested a fix", post_id
    )
    assert _count_notifications(id=notif_id) == 1

    # Owner deletes the post
    resp = client.delete(
        f"{POSTS_URL}/{post_id}",
        headers=auth(_tok(owner_id)),
    )
    assert resp.status_code == 200

    # Notification must be gone
    assert _count_notifications(id=notif_id) == 0


# ── 2. delete_post removes suggestion_reply notifications ────────────────────

def test_delete_post_removes_suggestion_reply_notification(client):
    """A reply notification sent to another user about a post that its owner deletes → gone."""
    owner_id = _create_user("NC Owner2", "9830000003")
    reply_recipient_id = _create_user("NC ReplyRecip2", "9830000004")

    post_id = _create_post(owner_id, text="Post with reply notification")

    # Create a suggestion_reply notification for the reply_recipient pointing at this post
    notif_id = _create_notification(
        reply_recipient_id, "suggestion_reply", "Someone replied to your suggestion", post_id
    )
    assert _count_notifications(id=notif_id) == 1

    # Owner deletes the post
    resp = client.delete(
        f"{POSTS_URL}/{post_id}",
        headers=auth(_tok(owner_id)),
    )
    assert resp.status_code == 200

    # Notification must be gone
    assert _count_notifications(id=notif_id) == 0


# ── 3. delete_account removes other users' notifications for the owner's posts ──

def test_delete_account_removes_other_users_post_notifications(client):
    """delete_account of a post owner removes other users' notifications pointing at those posts."""
    owner_id = _create_user("NC AccountOwner3", "9830000005")
    other_user_id = _create_user("NC OtherUser3", "9830000006")
    third_user_id = _create_user("NC ThirdUser3", "9830000007")

    post_id = _create_post(owner_id, text="Owner post for account delete test")

    # Two other users each have a notification about this post
    notif_a = _create_notification(
        other_user_id, "post_suggestion", "Someone suggested on your post", post_id
    )
    notif_b = _create_notification(
        third_user_id, "suggestion_reply", "Someone replied on your suggestion", post_id
    )
    assert _count_notifications(id=notif_a) == 1
    assert _count_notifications(id=notif_b) == 1

    # Delete the account of the post owner
    resp = client.request(
        "DELETE",
        "/api/users/account",
        json={"password": "secret123"},
        headers=auth(_tok(owner_id)),
    )
    assert resp.status_code == 200

    # Both notifications must be gone
    assert _count_notifications(id=notif_a) == 0
    assert _count_notifications(id=notif_b) == 0


# ── 4. Admin hide keeps notifications intact ────────────────────────────────

def test_admin_hide_keeps_notifications(client):
    """Hiding a post via admin does NOT delete notifications."""
    owner_id = _create_user("NC HideOwner4", "9830000008")
    other_user_id = _create_user("NC HideOther4", "9830000009")

    post_id = _create_post(owner_id, text="Post to be hidden by admin")

    notif_id = _create_notification(
        other_user_id, "post_suggestion", "Notification before hide", post_id
    )
    assert _count_notifications(id=notif_id) == 1

    # Admin hides the post
    resp = client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "hide"},
        headers=auth(SEED["tokens"]["admin"]),
    )
    assert resp.status_code == 200

    # Notification must still be there
    assert _count_notifications(id=notif_id) == 1

    # Restore post and clean up
    client.patch(
        f"{ADMIN_FLAGS_URL}/post/{post_id}",
        json={"action": "restore"},
        headers=auth(SEED["tokens"]["admin"]),
    )
    db = SessionLocal()
    try:
        db.query(Notification).filter(Notification.id == notif_id).delete(synchronize_session=False)
        db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


# ── 5. Dead notification rows are filtered out ──────────────────────────────

def test_dead_notification_not_returned_by_get_notifications(client):
    """A dead notification (post_id pointing to a missing post) is not returned by GET /notifications."""
    user_id = _create_user("NC DeadNotif5", "9830000010")

    # Create a post, get its id, then delete it directly from the DB
    # leaving the notification as a dead row (simulating pre-cleanup state).
    post_id = _create_post(user_id, text="Post to be deleted directly")

    notif_id = _create_notification(
        user_id, "post_suggestion", "Dead notification", post_id
    )

    # Delete the post directly from DB, bypassing the API (simulates old dead row)
    db = SessionLocal()
    try:
        db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
        db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()

    # The notification row still exists in the DB
    assert _count_notifications(id=notif_id) == 1

    # But GET /notifications must not return it
    resp = client.get(NOTIFS_URL, headers=auth(_tok(user_id)))
    assert resp.status_code == 200
    ids = [n["id"] for n in resp.json()]
    assert notif_id not in ids


def test_dead_notification_not_counted_in_unread_count(client):
    """A dead notification is not counted in /notifications/unread-count."""
    user_id = _create_user("NC DeadCount5", "9830000011")

    post_id = _create_post(user_id, text="Post for unread count dead test")

    notif_id = _create_notification(
        user_id, "post_suggestion", "Dead unread notification", post_id
    )

    # Delete the post directly from DB
    db = SessionLocal()
    try:
        db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
        db.query(Post).filter(Post.id == post_id).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()

    # The notification row is still unread
    assert _count_notifications(id=notif_id) == 1

    # unread-count must not count it
    resp = client.get(f"{NOTIFS_URL}/unread-count", headers=auth(_tok(user_id)))
    assert resp.status_code == 200
    assert resp.json()["count"] == 0

    # Cleanup
    db = SessionLocal()
    try:
        db.query(Notification).filter(Notification.id == notif_id).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()
