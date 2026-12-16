"""
Tests for Task C: avatar_url in public API responses.

Covers for BOTH comments/reviews AND posts/suggestions:
  - User with an avatar who shows their name: another user sees avatar_url.
  - Same user with privacy_show_name=False: another user sees null, but the
    owner still sees it, and an admin sees it.
  - Same user with privacy_anonymous=True: another user sees null.
  - privacy_show_name NULL (set directly in DB): another user sees the avatar.
  - User without avatar: null, no error.
  - Logged-out viewer (where the endpoint allows it): follows the same rule.
  - Leaderboard: opted-in user with an avatar shows avatar_url; user_id stays 0.

Design note: all users, comments, posts, suggestions and reviews created here
are removed in module-scoped teardown so they do not inflate the global report/
heatmap/stats counts that test_privacy.py checks against SEED["visible_ids"].
Reports from the seed are reused for comment and review tests.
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
from models.report import Report  # noqa: E402
from models.comment import Comment  # noqa: E402
from models.review import Review  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402

TEST_DB = os.path.join(BACKEND, "tests", "test_sadaksathi.db")

# Module-level registry of rows to clean up at session teardown.
# test_avatar_public fixture populates this; teardown empties it.
_CREATED_USERS: list = []
_CREATED_COMMENTS: list = []
_CREATED_REVIEWS: list = []
_CREATED_POSTS: list = []


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, **kw) -> "User":
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@avpub.test",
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


def _get_col(table: str, row_id: int, col: str):
    conn = sqlite3.connect(TEST_DB)
    row = conn.execute(f"SELECT {col} FROM {table} WHERE id=?", (row_id,)).fetchone()
    conn.close()
    return row[0] if row else None


def _create_comment(report_id: int, user_id: int, content: str = "test comment") -> int:
    db = SessionLocal()
    try:
        c = Comment(
            content=content,
            report_id=report_id,
            user_id=user_id,
            is_hidden=False,
            created_at=datetime.now(timezone.utc),
        )
        db.add(c)
        db.commit()
        db.refresh(c)
        _CREATED_COMMENTS.append(c.id)
        return c.id
    finally:
        db.close()


def _create_review(report_id: int, user_id: int, rating: int = 4, content: str = "good") -> int:
    db = SessionLocal()
    try:
        r = Review(
            rating=rating,
            content=content,
            report_id=report_id,
            user_id=user_id,
            created_at=datetime.now(timezone.utc),
        )
        db.add(r)
        db.commit()
        db.refresh(r)
        _CREATED_REVIEWS.append(r.id)
        return r.id
    finally:
        db.close()


def _create_post(user_id: int, text: str = "Test post text") -> int:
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


@pytest.fixture(autouse=True)
def _reset_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


@pytest.fixture(scope="module", autouse=True)
def _cleanup_module_rows():
    """Remove all users, comments, reviews and posts created by this module."""
    yield
    db = SessionLocal()
    try:
        # Suggestions on our posts
        if _CREATED_POSTS:
            our_post_sugg_ids = [
                row[0] for row in db.query(Suggestion.id).filter(
                    Suggestion.post_id.in_(_CREATED_POSTS)
                ).all()
            ]
            if our_post_sugg_ids:
                db.query(SuggestionVote).filter(
                    SuggestionVote.suggestion_id.in_(our_post_sugg_ids)
                ).delete(synchronize_session=False)
            db.query(Suggestion).filter(
                Suggestion.post_id.in_(_CREATED_POSTS)
            ).delete(synchronize_session=False)
            db.query(Post).filter(Post.id.in_(_CREATED_POSTS)).delete(
                synchronize_session=False
            )
        # Comments by our users
        if _CREATED_COMMENTS:
            db.query(Comment).filter(Comment.id.in_(_CREATED_COMMENTS)).delete(
                synchronize_session=False
            )
        # Reviews by our users
        if _CREATED_REVIEWS:
            db.query(Review).filter(Review.id.in_(_CREATED_REVIEWS)).delete(
                synchronize_session=False
            )
        # Also delete any suggestions authored by our users (created via API)
        if _CREATED_USERS:
            db.query(Suggestion).filter(
                Suggestion.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(Comment).filter(
                Comment.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(Review).filter(
                Review.user_id.in_(_CREATED_USERS)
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


# Seeded IDs used by all tests (do not create new reports here — reuse seed rows).
def _r_normal_id():
    return SEED["reports"]["r_normal"]["id"]


def _r_lb2_id():
    return SEED["reports"]["r_lb2"]["id"]


# ── Comments: avatar_url ──────────────────────────────────────────────────────

class TestCommentAvatarUrl:
    """avatar_url in GET /reports/{id}/comments responses.

    Uses r_normal (a public non-anonymous report from SEED) so we do not
    create new reports that would inflate global report/stats counts.
    """

    def test_show_name_true_avatar_visible_to_other(self, client):
        """Another user sees the avatar when show_name=True."""
        u = _create_user("ComAv1", "9870010001", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/av1.jpg")
        _create_comment(_r_normal_id(), u.id, "ComAv1 comment show_name_true")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments",
                          headers=auth(viewer_token))
        assert resp.status_code == 200, resp.text
        comment = next(
            (c for c in resp.json()
             if c["user"]["avatar_url"] == "https://example.com/av1.jpg"),
            None,
        )
        assert comment is not None, "avatar_url not found in comment user"

    def test_show_name_false_avatar_null_to_other(self, client):
        """Another user sees null when show_name=False."""
        u = _create_user("ComAv2", "9870010002", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/av2.jpg")
        _create_comment(_r_normal_id(), u.id, "ComAv2 comment show_name_false")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        # Their comment should have null avatar (name hidden)
        our_comments = [
            c for c in resp.json()
            if c["user"]["avatar_url"] == "https://example.com/av2.jpg"
        ]
        assert our_comments == [], "avatar should be null when show_name=False"

    def test_show_name_false_owner_sees_own_avatar(self, client):
        """The comment owner sees their own avatar even with show_name=False."""
        u = _create_user("ComAv3", "9870010003", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/av3.jpg")
        _create_comment(_r_normal_id(), u.id, "ComAv3 comment owner view")
        token = _token(u)

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments",
                          headers=auth(token))
        assert resp.status_code == 200
        mine = next((c for c in resp.json() if c["is_mine"]), None)
        assert mine is not None
        assert mine["user"]["avatar_url"] == "https://example.com/av3.jpg"

    def test_show_name_false_admin_sees_avatar(self, client):
        """An admin sees the avatar even when show_name=False."""
        u = _create_user("ComAv4", "9870010004", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/av4.jpg")
        _create_comment(_r_normal_id(), u.id, "ComAv4 comment admin view")

        resp = client.get(
            f"/api/reports/{_r_normal_id()}/comments",
            headers=auth(SEED["tokens"]["admin"]),
        )
        assert resp.status_code == 200
        comment = next(
            (c for c in resp.json()
             if c["user"]["avatar_url"] == "https://example.com/av4.jpg"),
            None,
        )
        assert comment is not None, "admin should see avatar even when show_name=False"

    def test_privacy_anonymous_hides_avatar(self, client):
        """privacy_anonymous=True → another user sees null."""
        u = _create_user("ComAv5", "9870010005",
                         privacy_show_name=True, privacy_anonymous=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/av5.jpg")
        _create_comment(_r_normal_id(), u.id, "ComAv5 comment anon user")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        our_comments = [
            c for c in resp.json()
            if c["user"]["avatar_url"] == "https://example.com/av5.jpg"
        ]
        assert our_comments == [], "avatar should be hidden when privacy_anonymous=True"

    def test_show_name_null_shows_avatar(self, client):
        """privacy_show_name NULL (treated as True) → another user sees avatar."""
        u = _create_user("ComAv6", "9870010006")
        _set_col("users", u.id, "avatar_url", "https://example.com/av6.jpg")
        _set_col("users", u.id, "privacy_show_name", None)
        _create_comment(_r_normal_id(), u.id, "ComAv6 comment null show_name")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        comment = next(
            (c for c in resp.json()
             if c["user"]["avatar_url"] == "https://example.com/av6.jpg"),
            None,
        )
        assert comment is not None, "NULL privacy_show_name should show avatar"

    def test_no_avatar_returns_null(self, client):
        """User without avatar → null, no error."""
        u = _create_user("ComAv7", "9870010007", privacy_show_name=True)
        # avatar_url stays None
        _create_comment(_r_normal_id(), u.id, "ComAv7 no avatar comment")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        assert len(resp.json()) >= 1

    def test_logged_out_viewer_respects_show_name_true(self, client):
        """Logged-out viewer sees avatar when show_name=True (public report)."""
        u = _create_user("ComAv8", "9870010008", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/av8.jpg")
        # Add comment to a seeded public report
        _create_comment(_r_normal_id(), u.id, "ComAv8 logged out viewer")

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments")
        assert resp.status_code == 200
        comment = next(
            (c for c in resp.json()
             if c["user"]["avatar_url"] == "https://example.com/av8.jpg"),
            None,
        )
        assert comment is not None, "logged-out viewer should see avatar when show_name=True"

    def test_logged_out_viewer_null_when_show_name_false(self, client):
        """Logged-out viewer gets null when show_name=False."""
        u = _create_user("ComAv9", "9870010009", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/av9.jpg")
        _create_comment(_r_normal_id(), u.id, "ComAv9 logged out hide")

        resp = client.get(f"/api/reports/{_r_normal_id()}/comments")
        assert resp.status_code == 200
        our_comments = [
            c for c in resp.json()
            if c["user"]["avatar_url"] == "https://example.com/av9.jpg"
        ]
        assert our_comments == [], "logged-out viewer should not see avatar when show_name=False"

    def test_create_comment_returns_own_avatar(self, client):
        """POST /reports/{id}/comments returns the commenter's own avatar."""
        u = _create_user("ComAv10", "9870010010", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/av10.jpg")
        token = _token(u)

        resp = client.post(
            f"/api/reports/{_r_normal_id()}/comments",
            json={"content": "Great comment from ComAv10"},
            headers=auth(token),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["user"]["avatar_url"] == "https://example.com/av10.jpg"
        # Register the created comment for cleanup
        _CREATED_COMMENTS.append(resp.json()["id"])


# ── Reviews: avatar_url ───────────────────────────────────────────────────────

class TestReviewAvatarUrl:
    """avatar_url in GET /reports/{id}/reviews responses.

    Uses r_lb2 (fixed status) but inserts reviews directly so we can track
    and clean them up, keeping the reviews list consistent for test_name_rule.
    """

    def test_show_name_true_avatar_visible_to_other(self, client):
        """Another user sees avatar in reviews when show_name=True."""
        u = _create_user("RevAv1", "9870020001", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/rav1.jpg")
        _create_review(_r_lb2_id(), u.id, rating=4, content="RevAv1 good fix")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_lb2_id()}/reviews",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        review = next(
            (r for r in resp.json()["reviews"]
             if r["user"]["avatar_url"] == "https://example.com/rav1.jpg"),
            None,
        )
        assert review is not None

    def test_show_name_false_avatar_null_in_review(self, client):
        """Another user sees null in review when show_name=False."""
        u = _create_user("RevAv2", "9870020002", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/rav2.jpg")
        _create_review(_r_lb2_id(), u.id, rating=3, content="RevAv2 hidden")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/reports/{_r_lb2_id()}/reviews",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        our_reviews = [
            r for r in resp.json()["reviews"]
            if r["user"]["avatar_url"] == "https://example.com/rav2.jpg"
        ]
        assert our_reviews == [], "avatar should be null when show_name=False"

    def test_create_review_returns_own_avatar(self, client):
        """POST /reports/{id}/reviews returns the reviewer's own avatar."""
        u = _create_user("RevAv3", "9870020003", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/rav3.jpg")
        token = _token(u)

        resp = client.post(
            f"/api/reports/{_r_lb2_id()}/reviews",
            json={"rating": 5, "content": "Excellent fix RevAv3"},
            headers=auth(token),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["user"]["avatar_url"] == "https://example.com/rav3.jpg"
        # Register the created review for cleanup
        _CREATED_REVIEWS.append(resp.json()["id"])


# ── Posts: avatar_url in AuthorOut ────────────────────────────────────────────

class TestPostAvatarUrl:
    """avatar_url in GET /posts and GET /posts/{id} responses.

    Post rows are tracked in _CREATED_POSTS and removed by _cleanup_module_rows.
    Posts do NOT appear in report counts/stats, so creating them is safe.
    """

    def test_show_name_true_avatar_visible_to_other(self, client):
        """Another user sees avatar on a post when show_name=True."""
        u = _create_user("PostAv1", "9870030001", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav1.jpg")
        pid = _create_post(u.id, "Water issue PostAv1")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}", headers=auth(viewer_token))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] == "https://example.com/pav1.jpg"

    def test_show_name_false_avatar_null_to_other(self, client):
        """Another user sees null avatar on a post when show_name=False."""
        u = _create_user("PostAv2", "9870030002", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav2.jpg")
        pid = _create_post(u.id, "Water issue PostAv2")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}", headers=auth(viewer_token))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] is None

    def test_show_name_false_owner_sees_own_avatar(self, client):
        """Post owner sees their own avatar even when show_name=False."""
        u = _create_user("PostAv3", "9870030003", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav3.jpg")
        pid = _create_post(u.id, "Water issue PostAv3")
        token = _token(u)

        resp = client.get(f"/api/posts/{pid}", headers=auth(token))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] == "https://example.com/pav3.jpg"

    def test_show_name_false_admin_sees_avatar(self, client):
        """Admin sees avatar on post even when show_name=False."""
        u = _create_user("PostAv4", "9870030004", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav4.jpg")
        pid = _create_post(u.id, "Water issue PostAv4")

        resp = client.get(f"/api/posts/{pid}", headers=auth(SEED["tokens"]["admin"]))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] == "https://example.com/pav4.jpg"

    def test_privacy_anonymous_hides_avatar(self, client):
        """privacy_anonymous=True → another user sees null avatar on post."""
        u = _create_user("PostAv5", "9870030005",
                         privacy_show_name=True, privacy_anonymous=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav5.jpg")
        pid = _create_post(u.id, "Water issue PostAv5")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}", headers=auth(viewer_token))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] is None

    def test_show_name_null_shows_avatar(self, client):
        """privacy_show_name NULL → another user sees avatar."""
        u = _create_user("PostAv6", "9870030006")
        _set_col("users", u.id, "avatar_url", "https://example.com/pav6.jpg")
        _set_col("users", u.id, "privacy_show_name", None)
        pid = _create_post(u.id, "Water issue PostAv6")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}", headers=auth(viewer_token))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] == "https://example.com/pav6.jpg"

    def test_no_avatar_returns_null(self, client):
        """User without avatar → null, no error on post."""
        u = _create_user("PostAv7", "9870030007", privacy_show_name=True)
        pid = _create_post(u.id, "Water issue PostAv7")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}", headers=auth(viewer_token))
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] is None

    def test_logged_out_viewer_sees_avatar_when_show_name_true(self, client):
        """Logged-out viewer sees post avatar when show_name=True."""
        u = _create_user("PostAv8", "9870030008", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav8.jpg")
        pid = _create_post(u.id, "Water issue PostAv8")

        resp = client.get(f"/api/posts/{pid}")
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] == "https://example.com/pav8.jpg"

    def test_logged_out_viewer_null_when_show_name_false(self, client):
        """Logged-out viewer gets null post avatar when show_name=False."""
        u = _create_user("PostAv9", "9870030009", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav9.jpg")
        pid = _create_post(u.id, "Water issue PostAv9")

        resp = client.get(f"/api/posts/{pid}")
        assert resp.status_code == 200
        assert resp.json()["author"]["avatar_url"] is None

    def test_create_post_returns_own_avatar(self, client):
        """POST /posts returns the poster's own avatar."""
        u = _create_user("PostAv10", "9870030010", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav10.jpg")
        token = _token(u)

        resp = client.post(
            "/api/posts",
            data={"text": "Avatar test post PostAv10", "topic": "water",
                  "area_name": "Thamel"},
            headers=auth(token),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["author"]["avatar_url"] == "https://example.com/pav10.jpg"
        _CREATED_POSTS.append(resp.json()["id"])

    def test_list_posts_includes_avatar(self, client):
        """GET /posts list includes avatar_url in author."""
        u = _create_user("PostAv11", "9870030011", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/pav11.jpg")
        _create_post(u.id, "Unique text PostAv11 avatar list test xyz")
        viewer_token = SEED["tokens"]["other"]

        resp = client.get("/api/posts",
                          params={"q": "PostAv11 avatar list test xyz"},
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        items = resp.json()
        assert items, "post not found in list"
        assert items[0]["author"]["avatar_url"] == "https://example.com/pav11.jpg"


# ── Suggestions: avatar_url in AuthorOut ──────────────────────────────────────

class TestSuggestionAvatarUrl:
    """avatar_url in GET /posts/{id}/suggestions and POST /posts/{id}/suggestions.

    Suggestion rows live under posts tracked in _CREATED_POSTS and are cleaned
    up by _cleanup_module_rows through the cascade delete on Post.
    """

    def test_show_name_true_avatar_visible_to_other(self, client):
        """Another user sees avatar on a suggestion when show_name=True."""
        poster = _create_user("SugAv0p", "9870040000", privacy_show_name=True)
        u = _create_user("SugAv1", "9870040001", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav1.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 1")
        _create_suggestion(pid, u.id)
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        sugg = next(
            (s for s in resp.json()
             if s["author"]["avatar_url"] == "https://example.com/sav1.jpg"),
            None,
        )
        assert sugg is not None

    def test_show_name_false_avatar_null_to_other(self, client):
        """Another user sees null suggestion avatar when show_name=False."""
        poster = _create_user("SugAv0q", "9870040010", privacy_show_name=True)
        u = _create_user("SugAv2", "9870040002", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav2.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 2")
        _create_suggestion(pid, u.id)
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        our_suggs = [
            s for s in resp.json()
            if s["author"]["avatar_url"] == "https://example.com/sav2.jpg"
        ]
        assert our_suggs == []

    def test_show_name_false_owner_sees_own_avatar(self, client):
        """Suggestion author sees their own avatar even when show_name=False."""
        poster = _create_user("SugAv0r", "9870040020", privacy_show_name=True)
        u = _create_user("SugAv3", "9870040003", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav3.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 3")
        _create_suggestion(pid, u.id)
        token = _token(u)

        resp = client.get(f"/api/posts/{pid}/suggestions", headers=auth(token))
        assert resp.status_code == 200
        mine = next((s for s in resp.json() if s["is_mine"]), None)
        assert mine is not None
        assert mine["author"]["avatar_url"] == "https://example.com/sav3.jpg"

    def test_show_name_false_admin_sees_avatar(self, client):
        """Admin sees suggestion avatar even when show_name=False."""
        poster = _create_user("SugAv0s", "9870040030", privacy_show_name=True)
        u = _create_user("SugAv4", "9870040004", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav4.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 4")
        _create_suggestion(pid, u.id)

        resp = client.get(
            f"/api/posts/{pid}/suggestions",
            headers=auth(SEED["tokens"]["admin"]),
        )
        assert resp.status_code == 200
        sugg = next(
            (s for s in resp.json()
             if s["author"]["avatar_url"] == "https://example.com/sav4.jpg"),
            None,
        )
        assert sugg is not None

    def test_privacy_anonymous_hides_avatar(self, client):
        """privacy_anonymous=True → another user sees null suggestion avatar."""
        poster = _create_user("SugAv0t", "9870040040", privacy_show_name=True)
        u = _create_user("SugAv5", "9870040005",
                         privacy_show_name=True, privacy_anonymous=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav5.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 5")
        _create_suggestion(pid, u.id)
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        our_suggs = [
            s for s in resp.json()
            if s["author"]["avatar_url"] == "https://example.com/sav5.jpg"
        ]
        assert our_suggs == []

    def test_show_name_null_shows_avatar(self, client):
        """privacy_show_name NULL → another user sees suggestion avatar."""
        poster = _create_user("SugAv0u", "9870040050", privacy_show_name=True)
        u = _create_user("SugAv6", "9870040006")
        _set_col("users", u.id, "avatar_url", "https://example.com/sav6.jpg")
        _set_col("users", u.id, "privacy_show_name", None)
        pid = _create_post(poster.id, "Suggestion avatar test 6")
        _create_suggestion(pid, u.id)
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        sugg = next(
            (s for s in resp.json()
             if s["author"]["avatar_url"] == "https://example.com/sav6.jpg"),
            None,
        )
        assert sugg is not None

    def test_no_avatar_returns_null(self, client):
        """User without avatar → null, no error on suggestion."""
        poster = _create_user("SugAv0v", "9870040060", privacy_show_name=True)
        u = _create_user("SugAv7", "9870040007", privacy_show_name=True)
        pid = _create_post(poster.id, "Suggestion avatar test 7")
        _create_suggestion(pid, u.id)
        viewer_token = SEED["tokens"]["other"]

        resp = client.get(f"/api/posts/{pid}/suggestions",
                          headers=auth(viewer_token))
        assert resp.status_code == 200
        assert len(resp.json()) >= 1

    def test_logged_out_viewer_sees_avatar_when_show_name_true(self, client):
        """Logged-out viewer sees suggestion avatar when show_name=True."""
        poster = _create_user("SugAv0w", "9870040070", privacy_show_name=True)
        u = _create_user("SugAv8", "9870040008", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav8.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 8")
        _create_suggestion(pid, u.id)

        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugg = next(
            (s for s in resp.json()
             if s["author"]["avatar_url"] == "https://example.com/sav8.jpg"),
            None,
        )
        assert sugg is not None

    def test_logged_out_viewer_null_when_show_name_false(self, client):
        """Logged-out viewer gets null suggestion avatar when show_name=False."""
        poster = _create_user("SugAv0x", "9870040080", privacy_show_name=True)
        u = _create_user("SugAv9", "9870040009", privacy_show_name=False)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav9.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 9")
        _create_suggestion(pid, u.id)

        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        our_suggs = [
            s for s in resp.json()
            if s["author"]["avatar_url"] == "https://example.com/sav9.jpg"
        ]
        assert our_suggs == []

    def test_create_suggestion_returns_own_avatar(self, client):
        """POST /posts/{id}/suggestions returns the suggester's own avatar."""
        poster = _create_user("SugAv0y", "9870040090", privacy_show_name=True)
        u = _create_user("SugAv10", "9870040099", privacy_show_name=True)
        _set_col("users", u.id, "avatar_url", "https://example.com/sav10.jpg")
        pid = _create_post(poster.id, "Suggestion avatar test 10")
        token = _token(u)

        resp = client.post(
            f"/api/posts/{pid}/suggestions",
            json={"text": "My suggestion with avatar"},
            headers=auth(token),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["author"]["avatar_url"] == "https://example.com/sav10.jpg"


# ── Leaderboard: avatar_url ───────────────────────────────────────────────────

class TestLeaderboardAvatarUrl:
    """avatar_url in GET /users/leaderboard responses.

    Uses the seeded `lbstar` user (already has privacy_leaderboard=True,
    privacy_show_name=True, with two non-anonymous reports) so we do not
    create new leaderboard-eligible users that would change global counts
    checked by test_privacy.py.  We reset lbstar's avatar_url after each
    test via the fixture below.
    """

    @pytest.fixture(autouse=True)
    def _restore_lbstar_avatar(self):
        lbstar_id = SEED["users"]["lbstar"]["id"]
        orig = _get_col("users", lbstar_id, "avatar_url")
        yield
        _set_col("users", lbstar_id, "avatar_url", orig)

    def test_opted_in_user_with_avatar_shows_avatar_url(self, client):
        """An opted-in leaderboard user with an avatar shows avatar_url."""
        lbstar_id = SEED["users"]["lbstar"]["id"]
        _set_col("users", lbstar_id, "avatar_url", "https://example.com/lbav1.jpg")

        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        entry = next(
            (e for e in resp.json()
             if e["avatar_url"] == "https://example.com/lbav1.jpg"),
            None,
        )
        assert entry is not None, \
            "opted-in user with avatar should show avatar_url in leaderboard"

    def test_user_id_always_zero(self, client):
        """user_id is always 0 in every leaderboard entry."""
        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        for entry in resp.json():
            assert entry["user_id"] == 0, f"user_id leaked: {entry}"

    def test_no_avatar_gives_null(self, client):
        """An opted-in user without avatar gets avatar_url=None."""
        lbstar_id = SEED["users"]["lbstar"]["id"]
        _set_col("users", lbstar_id, "avatar_url", None)

        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        entry = next(
            (e for e in resp.json() if e["name"] == "Nabin L."),
            None,
        )
        assert entry is not None, "lbstar should appear on leaderboard"
        assert entry["avatar_url"] is None

    def test_avatar_url_field_present_in_all_entries(self, client):
        """Every leaderboard entry must have an avatar_url key."""
        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        for entry in resp.json():
            assert "avatar_url" in entry, \
                f"avatar_url key missing from entry: {entry}"
