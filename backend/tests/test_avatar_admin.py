"""
Tests for Task D: DELETE /admin/users/{user_id}/avatar
and author_id/author_avatar_url in GET /admin/flags content.

Style matches the other test files in this directory.
"""

import os
import sys
from unittest.mock import patch

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import create_access_token, hash_password  # noqa: E402
from models.user import User  # noqa: E402
from models.notification import Notification  # noqa: E402
from models.report import Report  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.flag import Flag  # noqa: E402
from models.comment import Comment  # noqa: E402


ADMIN_AVATAR_URL = "/api/admin/users/{user_id}/avatar"
FLAGS_URL = "/api/flags"
ADMIN_FLAGS_URL = "/api/admin/flags"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, avatar_url: str = None) -> int:
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@admintest.com",
            hashed_password=hash_password("secret123"),
            avatar_url=avatar_url,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _get_user(user_id: int):
    db = SessionLocal()
    try:
        return db.query(User).filter(User.id == user_id).first()
    finally:
        db.close()


def _get_notifications(user_id: int):
    db = SessionLocal()
    try:
        return db.query(Notification).filter(Notification.user_id == user_id).all()
    finally:
        db.close()


def _create_post(user_id: int, text: str = "Test post") -> int:
    db = SessionLocal()
    try:
        p = Post(
            user_id=user_id,
            text=text,
            topic="roads",
            area_name="Test Area",
        )
        db.add(p)
        db.commit()
        db.refresh(p)
        return p.id
    finally:
        db.close()


def _create_suggestion(post_id: int, user_id: int, text: str = "Test suggestion") -> int:
    db = SessionLocal()
    try:
        s = Suggestion(
            post_id=post_id,
            user_id=user_id,
            text=text,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _create_comment(report_id: int, user_id: int, content: str = "Test comment") -> int:
    db = SessionLocal()
    try:
        c = Comment(
            content=content,
            report_id=report_id,
            user_id=user_id,
        )
        db.add(c)
        db.commit()
        db.refresh(c)
        return c.id
    finally:
        db.close()


def _flag_target(client, token, target_type: str, target_id: int, reason: str = "spam"):
    resp = client.post(
        FLAGS_URL,
        json={"target_type": target_type, "target_id": target_id, "reason": reason},
        headers=auth(token),
    )
    # 201 = new flag, 409 = already flagged — both are acceptable for setup
    assert resp.status_code in (201, 409), resp.text


# ── 1. Admin removes a user's avatar ─────────────────────────────────────────

def test_admin_removes_avatar_200_clears_db_calls_delete_photo(client, admin_token):
    """Admin removes a user's avatar: 200, avatar_url is None in DB,
    delete_photo called with the old URL, user gets an avatar_removed notification."""
    old_url = "/uploads/fake_old_avatar.jpg"
    uid = _create_user("AvAdm1", "9890000001", avatar_url=old_url)

    deleted = []
    with patch("routes.admin.delete_photo", side_effect=lambda u: deleted.append(u)):
        resp = client.delete(
            ADMIN_AVATAR_URL.format(user_id=uid),
            headers=auth(admin_token),
        )

    assert resp.status_code == 200, resp.text
    assert resp.json() == {"avatar_url": None}

    # DB cleared
    u = _get_user(uid)
    assert u.avatar_url is None

    # delete_photo called with the old URL
    assert old_url in deleted, f"delete_photo not called with old url. Got: {deleted}"

    # Notification created
    notifs = _get_notifications(uid)
    avatar_notifs = [n for n in notifs if n.type == "avatar_removed"]
    assert len(avatar_notifs) == 1
    assert "moderator" in avatar_notifs[0].message.lower()
    assert avatar_notifs[0].report_id is None
    assert avatar_notifs[0].post_id is None


# ── 2. Non-admin gets 403 ─────────────────────────────────────────────────────

def test_non_admin_remove_avatar_returns_403(client, other_token):
    """A regular user trying to remove another user's avatar gets 403."""
    uid = _create_user("AvAdm2", "9890000002", avatar_url="/uploads/x.jpg")
    resp = client.delete(
        ADMIN_AVATAR_URL.format(user_id=uid),
        headers=auth(other_token),
    )
    assert resp.status_code == 403


# ── 3. No login gets 401 ──────────────────────────────────────────────────────

def test_no_login_remove_avatar_returns_401(client):
    """Unauthenticated request gets 401."""
    resp = client.delete(ADMIN_AVATAR_URL.format(user_id=99999))
    assert resp.status_code == 401


# ── 4. Unknown user id gives 404 ─────────────────────────────────────────────

def test_unknown_user_id_returns_404(client, admin_token):
    """Requesting a non-existent user id returns 404."""
    resp = client.delete(
        ADMIN_AVATAR_URL.format(user_id=9999999),
        headers=auth(admin_token),
    )
    assert resp.status_code == 404


# ── 5. User without avatar: 200, no notification ─────────────────────────────

def test_remove_avatar_no_avatar_200_no_notification(client, admin_token):
    """Removing the avatar of a user who has none: 200, no notification created."""
    uid = _create_user("AvAdm5", "9890000005")  # no avatar_url

    notifs_before = _get_notifications(uid)

    deleted = []
    with patch("routes.admin.delete_photo", side_effect=lambda u: deleted.append(u)):
        resp = client.delete(
            ADMIN_AVATAR_URL.format(user_id=uid),
            headers=auth(admin_token),
        )

    assert resp.status_code == 200, resp.text
    assert resp.json() == {"avatar_url": None}

    # No notification created
    notifs_after = _get_notifications(uid)
    assert len(notifs_after) == len(notifs_before)

    # delete_photo not called
    assert deleted == []


# ── 6. GET /admin/flags for a flagged comment contains author_id and
#        author_avatar_url ────────────────────────────────────────────────────

def test_flagged_comment_content_has_author_fields(client, admin_token, seed):
    """GET /admin/flags for a flagged comment includes author_id and author_avatar_url."""
    report_id = seed["reports"]["r_normal"]["id"]
    author_id = seed["users"]["other"]["id"]

    # Give the author a known avatar URL
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == author_id).first()
        u.avatar_url = "/uploads/other_avatar.jpg"
        db.commit()
    finally:
        db.close()

    comment_id = _create_comment(report_id, author_id, "Comment for author_id test")

    # Flag it from 3 distinct users to make it appear in open flags
    for phone in ["9890000011", "9890000012", "9890000013"]:
        flagger_id = _create_user(f"Flagger{phone}", phone)
        t = create_access_token({"sub": str(flagger_id)})
        _flag_target(client, t, "comment", comment_id)

    resp = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    assert resp.status_code == 200

    items = resp.json()["items"]
    group = next(
        (g for g in items if g["target_type"] == "comment" and g["target_id"] == comment_id),
        None,
    )
    assert group is not None, f"Comment {comment_id} not found in flagged items"
    content = group["content"]
    assert "author_id" in content
    assert "author_avatar_url" in content
    assert content["author_id"] == author_id
    assert content["author_avatar_url"] == "/uploads/other_avatar.jpg"


# ── 7. GET /admin/flags for a flagged post/suggestion contains author_id and
#        author_avatar_url ────────────────────────────────────────────────────

def test_flagged_post_content_has_author_fields(client, admin_token):
    """GET /admin/flags for a flagged post includes author_id and author_avatar_url."""
    author_id = _create_user("PostAuthor", "9890000020", avatar_url="/uploads/post_author.jpg")
    post_id = _create_post(author_id, "Flagged post for author_id test")

    flagger_id = _create_user("PostFlagger", "9890000021")
    t = create_access_token({"sub": str(flagger_id)})
    _flag_target(client, t, "post", post_id)

    resp = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    assert resp.status_code == 200

    items = resp.json()["items"]
    group = next(
        (g for g in items if g["target_type"] == "post" and g["target_id"] == post_id),
        None,
    )
    assert group is not None, f"Post {post_id} not found in flagged items"
    content = group["content"]
    assert content["author_id"] == author_id
    assert content["author_avatar_url"] == "/uploads/post_author.jpg"


def test_flagged_suggestion_content_has_author_fields(client, admin_token):
    """GET /admin/flags for a flagged suggestion includes author_id and author_avatar_url."""
    post_author_id = _create_user("SugPostAuthor", "9890000030")
    post_id = _create_post(post_author_id, "Post for suggestion flag test")

    sug_author_id = _create_user("SugAuthor", "9890000031", avatar_url="/uploads/sug_author.jpg")
    suggestion_id = _create_suggestion(post_id, sug_author_id, "Flagged suggestion")

    flagger_id = _create_user("SugFlagger", "9890000032")
    t = create_access_token({"sub": str(flagger_id)})
    _flag_target(client, t, "suggestion", suggestion_id)

    resp = client.get(ADMIN_FLAGS_URL, headers=auth(admin_token))
    assert resp.status_code == 200

    items = resp.json()["items"]
    group = next(
        (g for g in items if g["target_type"] == "suggestion" and g["target_id"] == suggestion_id),
        None,
    )
    assert group is not None, f"Suggestion {suggestion_id} not found in flagged items"
    content = group["content"]
    assert content["author_id"] == sug_author_id
    assert content["author_avatar_url"] == "/uploads/sug_author.jpg"


# ── 8. Notification list loads with avatar_removed type ──────────────────────

def test_notification_list_loads_with_avatar_removed_type(client, admin_token):
    """GET /notifications returns without error when an avatar_removed
    notification (no report_id, no post_id) is present."""
    uid = _create_user("NotifTest", "9890000040", avatar_url="/uploads/notif_test.jpg")
    token = create_access_token({"sub": str(uid)})

    # Admin removes avatar, which creates the notification
    with patch("routes.admin.delete_photo"):
        resp = client.delete(
            ADMIN_AVATAR_URL.format(user_id=uid),
            headers=auth(admin_token),
        )
    assert resp.status_code == 200

    # The user's notification list must load without error
    list_resp = client.get("/api/notifications", headers=auth(token))
    assert list_resp.status_code == 200
    notifs = list_resp.json()

    # The avatar_removed notification must appear
    types = [n["type"] for n in notifs]
    assert "avatar_removed" in types

    # report_id and post_id must be None for it
    avatar_notif = next(n for n in notifs if n["type"] == "avatar_removed")
    assert avatar_notif["report_id"] is None
    assert avatar_notif["post_id"] is None

    # Unread count endpoint must also work
    count_resp = client.get("/api/notifications/unread-count", headers=auth(token))
    assert count_resp.status_code == 200
    assert count_resp.json()["count"] >= 1
