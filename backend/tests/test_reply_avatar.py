"""
Tests for E3b Part 1: author_avatar_url in ReplyOut.

Covers:
  - Reply author with avatar and privacy_show_name=True  → another user sees
    a non-null author_avatar_url.
  - Same author with privacy_show_name=False → other user sees null;
    the author themselves sees it; admin sees it.
  - Author with privacy_anonymous=True → other user sees null.
  - Author without avatar → null.
"""

import os
import sqlite3
import sys
from datetime import datetime, timezone

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from models.user import User  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402

TEST_DB = os.path.join(BACKEND, "tests", "test_sadaksathi.db")

# Module-level registry of rows to clean up at session teardown.
_CREATED_USERS: list = []
_CREATED_POSTS: list = []


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, **kw) -> "User":
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@replyav.test",
            hashed_password=hash_password("secret123"),
            **kw,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        _CREATED_USERS.append(u.id)
        return u
    finally:
        db.close()


def _token(user: "User") -> str:
    return create_access_token({"sub": str(user.id)})


def _set_col(table: str, row_id: int, col: str, val):
    """Set a single column to val (None → NULL) via raw sqlite3."""
    conn = sqlite3.connect(TEST_DB)
    if val is None:
        conn.execute(f"UPDATE {table} SET {col}=NULL WHERE id=?", (row_id,))
    else:
        conn.execute(f"UPDATE {table} SET {col}=? WHERE id=?", (val, row_id))
    conn.commit()
    conn.close()


def _create_post(user_id: int, text: str = "Reply avatar test post") -> int:
    db = SessionLocal()
    try:
        p = Post(
            user_id=user_id,
            text=text,
            topic="water",
            area_name="Thamel, Kathmandu",
            is_hidden=False,
            is_solved=False,
            created_at=datetime.now(timezone.utc),
        )
        db.add(p)
        db.commit()
        db.refresh(p)
        _CREATED_POSTS.append(p.id)
        return p.id
    finally:
        db.close()


def _create_suggestion(post_id: int, user_id: int, text: str = "A suggestion") -> int:
    db = SessionLocal()
    try:
        s = Suggestion(
            post_id=post_id,
            user_id=user_id,
            text=text,
            is_hidden=False,
            created_at=datetime.now(timezone.utc),
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _create_reply(post_id: int, parent_id: int, user_id: int, text: str = "A reply") -> int:
    db = SessionLocal()
    try:
        r = Suggestion(
            post_id=post_id,
            parent_id=parent_id,
            user_id=user_id,
            text=text,
            is_hidden=False,
            created_at=datetime.now(timezone.utc),
        )
        db.add(r)
        db.commit()
        db.refresh(r)
        return r.id
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _reset_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


@pytest.fixture(scope="module", autouse=True)
def _cleanup_module_rows():
    """Remove all users and posts created by this module."""
    yield
    db = SessionLocal()
    try:
        if _CREATED_POSTS:
            our_sugg_ids = [
                row[0] for row in db.query(Suggestion.id).filter(
                    Suggestion.post_id.in_(_CREATED_POSTS)
                ).all()
            ]
            if our_sugg_ids:
                db.query(SuggestionVote).filter(
                    SuggestionVote.suggestion_id.in_(our_sugg_ids)
                ).delete(synchronize_session=False)
            db.query(Suggestion).filter(
                Suggestion.post_id.in_(_CREATED_POSTS)
            ).delete(synchronize_session=False)
            db.query(Post).filter(Post.id.in_(_CREATED_POSTS)).delete(
                synchronize_session=False
            )
        if _CREATED_USERS:
            db.query(Suggestion).filter(
                Suggestion.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(Post).filter(
                Post.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(User).filter(User.id.in_(_CREATED_USERS)).delete(
                synchronize_session=False
            )
        db.commit()
    finally:
        db.close()


# ── Tests ─────────────────────────────────────────────────────────────────────

class TestReplyAvatarUrl:
    """author_avatar_url in GET /posts/{id}/suggestions reply objects."""

    def test_show_name_true_avatar_visible_to_other(self, client):
        """Reply author with avatar and show_name=True → another user sees non-null author_avatar_url."""
        poster = _create_user("RavPoster1", "9880100001", privacy_show_name=True)
        author = _create_user("RavAuthor1", "9880100002", privacy_show_name=True)
        _set_col("users", author.id, "avatar_url", "https://example.com/rav1.jpg")
        pid = _create_post(poster.id, "Reply avatar test 1")
        sugg_id = _create_suggestion(pid, poster.id)
        _create_reply(pid, sugg_id, author.id, "Reply from RavAuthor1")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions", headers=auth(viewer_token))
        assert resp.status_code == 200, resp.text
        suggestions = resp.json()
        assert suggestions, "no suggestions returned"
        replies = suggestions[0]["replies"]
        assert replies, "no replies returned"
        reply = next(
            (r for r in replies if r["author_avatar_url"] == "https://example.com/rav1.jpg"),
            None,
        )
        assert reply is not None, "author_avatar_url not found in reply"

    def test_show_name_false_avatar_null_to_other(self, client):
        """Reply author with show_name=False → another user sees null author_avatar_url."""
        poster = _create_user("RavPoster2", "9880100011", privacy_show_name=True)
        author = _create_user("RavAuthor2", "9880100012", privacy_show_name=False)
        _set_col("users", author.id, "avatar_url", "https://example.com/rav2.jpg")
        pid = _create_post(poster.id, "Reply avatar test 2")
        sugg_id = _create_suggestion(pid, poster.id)
        _create_reply(pid, sugg_id, author.id, "Reply from RavAuthor2")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions", headers=auth(viewer_token))
        assert resp.status_code == 200, resp.text
        suggestions = resp.json()
        assert suggestions
        replies = suggestions[0]["replies"]
        assert replies
        # The reply should not expose the avatar URL to another user
        leaking = [r for r in replies if r["author_avatar_url"] == "https://example.com/rav2.jpg"]
        assert leaking == [], "avatar should be null when show_name=False"

    def test_show_name_false_author_sees_own_avatar(self, client):
        """Reply author sees their own author_avatar_url even with show_name=False."""
        poster = _create_user("RavPoster3", "9880100021", privacy_show_name=True)
        author = _create_user("RavAuthor3", "9880100022", privacy_show_name=False)
        _set_col("users", author.id, "avatar_url", "https://example.com/rav3.jpg")
        pid = _create_post(poster.id, "Reply avatar test 3")
        sugg_id = _create_suggestion(pid, poster.id)
        _create_reply(pid, sugg_id, author.id, "Reply from RavAuthor3")
        author_token = _token(author)

        resp = client.get(f"/api/posts/{pid}/suggestions", headers=auth(author_token))
        assert resp.status_code == 200, resp.text
        suggestions = resp.json()
        assert suggestions
        replies = suggestions[0]["replies"]
        assert replies
        mine = next((r for r in replies if r["is_mine"]), None)
        assert mine is not None, "own reply not found"
        assert mine["author_avatar_url"] == "https://example.com/rav3.jpg"

    def test_show_name_false_admin_sees_avatar(self, client):
        """Admin sees reply author_avatar_url even when show_name=False."""
        poster = _create_user("RavPoster4", "9880100031", privacy_show_name=True)
        author = _create_user("RavAuthor4", "9880100032", privacy_show_name=False)
        _set_col("users", author.id, "avatar_url", "https://example.com/rav4.jpg")
        pid = _create_post(poster.id, "Reply avatar test 4")
        sugg_id = _create_suggestion(pid, poster.id)
        _create_reply(pid, sugg_id, author.id, "Reply from RavAuthor4")

        resp = client.get(
            f"/api/posts/{pid}/suggestions",
            headers=auth(SEED["tokens"]["admin"]),
        )
        assert resp.status_code == 200, resp.text
        suggestions = resp.json()
        assert suggestions
        replies = suggestions[0]["replies"]
        assert replies
        reply = next(
            (r for r in replies if r["author_avatar_url"] == "https://example.com/rav4.jpg"),
            None,
        )
        assert reply is not None, "admin should see avatar even when show_name=False"

    def test_privacy_anonymous_hides_avatar(self, client):
        """Reply author with privacy_anonymous=True → another user sees null."""
        poster = _create_user("RavPoster5", "9880100041", privacy_show_name=True)
        author = _create_user("RavAuthor5", "9880100042",
                               privacy_show_name=True, privacy_anonymous=True)
        _set_col("users", author.id, "avatar_url", "https://example.com/rav5.jpg")
        pid = _create_post(poster.id, "Reply avatar test 5")
        sugg_id = _create_suggestion(pid, poster.id)
        _create_reply(pid, sugg_id, author.id, "Reply from RavAuthor5")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions", headers=auth(viewer_token))
        assert resp.status_code == 200, resp.text
        suggestions = resp.json()
        assert suggestions
        replies = suggestions[0]["replies"]
        assert replies
        leaking = [r for r in replies if r["author_avatar_url"] == "https://example.com/rav5.jpg"]
        assert leaking == [], "avatar should be hidden when privacy_anonymous=True"

    def test_no_avatar_returns_null(self, client):
        """Reply author without avatar → author_avatar_url is null."""
        poster = _create_user("RavPoster6", "9880100051", privacy_show_name=True)
        author = _create_user("RavAuthor6", "9880100052", privacy_show_name=True)
        # avatar_url stays None
        pid = _create_post(poster.id, "Reply avatar test 6")
        sugg_id = _create_suggestion(pid, poster.id)
        _create_reply(pid, sugg_id, author.id, "Reply from RavAuthor6")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions", headers=auth(viewer_token))
        assert resp.status_code == 200, resp.text
        suggestions = resp.json()
        assert suggestions
        replies = suggestions[0]["replies"]
        assert replies
        reply = replies[0]
        assert reply["author_avatar_url"] is None, "null avatar should give null author_avatar_url"
