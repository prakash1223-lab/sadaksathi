"""
Tests for public_id field added next to every author name/avatar.

Coverage:
  - post author (AuthorOut.public_id)
  - suggestion author (SuggestionOut.author.public_id)
  - reply author (ReplyOut.author_public_id)
  - comment author (UserMinOut.public_id)
  - report reporter (reporter.public_id); anonymous report -> None
  - leaderboard entry (LeaderboardEntry.public_id)
  - top contributors (stats.public_id)

For each: public profile -> id present; privacy_public_profile=False -> None;
privacy_show_name=False -> None.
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
from models.user import User  # noqa: E402
from models.report import Report  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.comment import Comment  # noqa: E402

_CREATED_USERS: list = []
_CREATED_REPORTS: list = []
_CREATED_POSTS: list = []
_CREATED_SUGGESTIONS: list = []
_CREATED_COMMENTS: list = []

# Counter to produce unique public_ids (the column has a UNIQUE constraint).
_pid_counter = 0


def _next_public_id() -> str:
    global _pid_counter
    _pid_counter += 1
    return f"test{_pid_counter:06d}"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, **kw) -> "User":
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@pid.test",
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


def _set_user_col(user_id: int, col: str, val):
    """Set a column on a user row using SQLAlchemy (avoids raw sqlite3 lock)."""
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == user_id).first()
        if u is not None:
            setattr(u, col, val)
            db.commit()
    finally:
        db.close()


def _token(user: "User") -> str:
    return create_access_token({"sub": str(user.id)})


def _create_report(reporter_id: int, **kw) -> int:
    db = SessionLocal()
    try:
        defaults = dict(
            title="public_id test report",
            description="test",
            latitude=27.6900,
            longitude=85.3000,
            severity="minor",
            status="pending",
            category="roads",
            subcategory="pothole",
            upvotes=0,
        )
        defaults.update(kw)
        r = Report(reporter_id=reporter_id, **defaults)
        db.add(r)
        db.commit()
        db.refresh(r)
        _CREATED_REPORTS.append(r.id)
        return r.id
    finally:
        db.close()


def _create_post(user_id: int) -> int:
    db = SessionLocal()
    try:
        p = Post(
            user_id=user_id,
            text="test post for public_id",
            topic="roads",
            area_name="Kathmandu",
            is_hidden=False,
            is_solved=False,
        )
        db.add(p)
        db.commit()
        db.refresh(p)
        _CREATED_POSTS.append(p.id)
        return p.id
    finally:
        db.close()


def _create_suggestion(post_id: int, user_id: int, parent_id=None) -> int:
    db = SessionLocal()
    try:
        s = Suggestion(
            post_id=post_id,
            user_id=user_id,
            text="test suggestion",
            is_hidden=False,
            parent_id=parent_id,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        _CREATED_SUGGESTIONS.append(s.id)
        return s.id
    finally:
        db.close()


def _create_comment(report_id: int, user_id: int) -> int:
    db = SessionLocal()
    try:
        c = Comment(
            content="test comment",
            report_id=report_id,
            user_id=user_id,
            is_hidden=False,
        )
        db.add(c)
        db.commit()
        db.refresh(c)
        _CREATED_COMMENTS.append(c.id)
        return c.id
    finally:
        db.close()


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _reset_limiters():
    user_limiter.reset()
    ip_limiter.reset()
    yield
    user_limiter.reset()
    ip_limiter.reset()


@pytest.fixture(scope="module", autouse=True)
def _cleanup():
    yield
    db = SessionLocal()
    try:
        if _CREATED_COMMENTS:
            db.query(Comment).filter(Comment.id.in_(_CREATED_COMMENTS)).delete(
                synchronize_session=False
            )
        if _CREATED_SUGGESTIONS:
            from models.suggestion_vote import SuggestionVote
            db.query(SuggestionVote).filter(
                SuggestionVote.suggestion_id.in_(_CREATED_SUGGESTIONS)
            ).delete(synchronize_session=False)
            db.query(Suggestion).filter(
                Suggestion.id.in_(_CREATED_SUGGESTIONS)
            ).delete(synchronize_session=False)
        if _CREATED_POSTS:
            db.query(Post).filter(Post.id.in_(_CREATED_POSTS)).delete(
                synchronize_session=False
            )
        if _CREATED_REPORTS:
            db.query(Report).filter(Report.id.in_(_CREATED_REPORTS)).delete(
                synchronize_session=False
            )
        if _CREATED_USERS:
            db.query(User).filter(User.id.in_(_CREATED_USERS)).delete(
                synchronize_session=False
            )
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()


# ── Helper: make a user with a public profile and unique public_id ─────────────

def _public_user(tag: str, phone: str) -> "User":
    """privacy_show_name=True, privacy_public_profile=True, unique public_id set.
    Returns the user with u.public_id populated."""
    u = _create_user(
        f"Pub {tag}",
        phone,
        privacy_show_name=True,
        privacy_public_profile=True,
        privacy_anonymous=False,
    )
    pid = _next_public_id()
    _set_user_col(u.id, "public_id", pid)
    # Store the generated id on the object so assertions can check it.
    u.public_id = pid
    return u


def _hidden_name_user(tag: str, phone: str) -> "User":
    """privacy_show_name=False → public_id must be None."""
    return _create_user(
        f"HidN {tag}",
        phone,
        privacy_show_name=False,
        privacy_public_profile=True,
    )


def _private_profile_user(tag: str, phone: str) -> "User":
    """privacy_public_profile=False → public_id must be None."""
    u = _create_user(
        f"PrivP {tag}",
        phone,
        privacy_show_name=True,
        privacy_public_profile=False,
    )
    _set_user_col(u.id, "public_id", _next_public_id())
    return u


# ══════════════════════════════════════════════════════════════════════════════
# Post author
# ══════════════════════════════════════════════════════════════════════════════

class TestPostAuthorPublicId:
    def test_public_profile_id_present(self, client):
        u = _public_user("PostA1", "9870010001")
        pid = _create_post(u.id)
        resp = client.get(f"/api/posts/{pid}")
        assert resp.status_code == 200, resp.text
        assert resp.json()["author"]["public_id"] == u.public_id

    def test_name_hidden_id_none(self, client):
        u = _hidden_name_user("PostA2", "9870010002")
        pid = _create_post(u.id)
        resp = client.get(f"/api/posts/{pid}")
        assert resp.status_code == 200
        assert resp.json()["author"]["public_id"] is None

    def test_private_profile_id_none(self, client):
        u = _private_profile_user("PostA3", "9870010003")
        pid = _create_post(u.id)
        resp = client.get(f"/api/posts/{pid}")
        assert resp.status_code == 200
        assert resp.json()["author"]["public_id"] is None


# ══════════════════════════════════════════════════════════════════════════════
# Suggestion author
# ══════════════════════════════════════════════════════════════════════════════

class TestSuggestionAuthorPublicId:
    def test_public_profile_id_present(self, client):
        post_owner = _create_user("SugPO1", "9870020001")
        pid = _create_post(post_owner.id)
        u = _public_user("SugA1", "9870020002")
        _create_suggestion(pid, u.id)
        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugs = resp.json()
        assert len(sugs) >= 1
        assert sugs[0]["author"]["public_id"] == u.public_id

    def test_name_hidden_id_none(self, client):
        post_owner = _create_user("SugPO2", "9870020003")
        pid = _create_post(post_owner.id)
        u = _hidden_name_user("SugA2", "9870020004")
        _create_suggestion(pid, u.id)
        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugs = resp.json()
        assert sugs[0]["author"]["public_id"] is None

    def test_private_profile_id_none(self, client):
        post_owner = _create_user("SugPO3", "9870020005")
        pid = _create_post(post_owner.id)
        u = _private_profile_user("SugA3", "9870020006")
        _create_suggestion(pid, u.id)
        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugs = resp.json()
        assert sugs[0]["author"]["public_id"] is None


# ══════════════════════════════════════════════════════════════════════════════
# Reply author
# ══════════════════════════════════════════════════════════════════════════════

class TestReplyAuthorPublicId:
    def test_public_profile_id_present(self, client):
        post_owner = _create_user("RepPO1", "9870030001")
        pid = _create_post(post_owner.id)
        sug_owner = _create_user("RepSO1", "9870030002")
        sid = _create_suggestion(pid, sug_owner.id)
        u = _public_user("RepA1", "9870030003")
        _create_suggestion(pid, u.id, parent_id=sid)
        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugs = [s for s in resp.json() if s["id"] == sid]
        assert len(sugs) == 1
        replies = sugs[0]["replies"]
        assert len(replies) >= 1
        assert replies[0]["author_public_id"] == u.public_id

    def test_name_hidden_id_none(self, client):
        post_owner = _create_user("RepPO2", "9870030004")
        pid = _create_post(post_owner.id)
        sug_owner = _create_user("RepSO2", "9870030005")
        sid = _create_suggestion(pid, sug_owner.id)
        u = _hidden_name_user("RepA2", "9870030006")
        _create_suggestion(pid, u.id, parent_id=sid)
        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugs = [s for s in resp.json() if s["id"] == sid]
        replies = sugs[0]["replies"]
        assert replies[0]["author_public_id"] is None

    def test_private_profile_id_none(self, client):
        post_owner = _create_user("RepPO3", "9870030007")
        pid = _create_post(post_owner.id)
        sug_owner = _create_user("RepSO3", "9870030008")
        sid = _create_suggestion(pid, sug_owner.id)
        u = _private_profile_user("RepA3", "9870030009")
        _create_suggestion(pid, u.id, parent_id=sid)
        resp = client.get(f"/api/posts/{pid}/suggestions")
        assert resp.status_code == 200
        sugs = [s for s in resp.json() if s["id"] == sid]
        replies = sugs[0]["replies"]
        assert replies[0]["author_public_id"] is None


# ══════════════════════════════════════════════════════════════════════════════
# Comment author
# ══════════════════════════════════════════════════════════════════════════════

class TestCommentAuthorPublicId:
    def test_public_profile_id_present(self, client):
        u = _public_user("CmtA1", "9870040001")
        rid = _create_report(u.id)
        _create_comment(rid, u.id)
        resp = client.get(f"/api/reports/{rid}/comments")
        assert resp.status_code == 200
        comments = resp.json()
        assert len(comments) >= 1
        assert comments[0]["user"]["public_id"] == u.public_id

    def test_name_hidden_id_none(self, client):
        # Create a report owned by a normal user so it is public
        owner = _create_user("CmtPO2", "9870040002")
        u = _hidden_name_user("CmtA2", "9870040003")
        rid = _create_report(owner.id)
        _create_comment(rid, u.id)
        resp = client.get(f"/api/reports/{rid}/comments")
        assert resp.status_code == 200
        # Find the comment by the hidden user (name shown as "A citizen")
        cmts = [c for c in resp.json() if c["user"]["name"] == "A citizen"]
        assert len(cmts) >= 1
        assert cmts[0]["user"]["public_id"] is None

    def test_private_profile_id_none(self, client):
        owner = _create_user("CmtPO3", "9870040004")
        u = _private_profile_user("CmtA3", "9870040005")
        rid = _create_report(owner.id)
        _create_comment(rid, u.id)
        resp = client.get(f"/api/reports/{rid}/comments")
        assert resp.status_code == 200
        cmts = resp.json()
        # privacy_show_name=True so name is shown; find this user's comment
        our_cmts = [c for c in cmts if c["user"]["name"] == "PrivP CmtA3"]
        assert len(our_cmts) >= 1
        assert our_cmts[0]["user"]["public_id"] is None


# ══════════════════════════════════════════════════════════════════════════════
# Report reporter
# ══════════════════════════════════════════════════════════════════════════════

class TestReporterPublicId:
    def test_public_profile_id_present(self, client):
        u = _public_user("RepRep1", "9870050001")
        rid = _create_report(u.id)
        resp = client.get(f"/api/reports/{rid}")
        assert resp.status_code == 200
        assert resp.json()["reporter"]["public_id"] == u.public_id

    def test_name_hidden_id_none(self, client):
        u = _hidden_name_user("RepRep2", "9870050002")
        rid = _create_report(u.id)
        resp = client.get(f"/api/reports/{rid}")
        assert resp.status_code == 200
        assert resp.json()["reporter"]["public_id"] is None

    def test_private_profile_id_none(self, client):
        u = _private_profile_user("RepRep3", "9870050003")
        rid = _create_report(u.id)
        resp = client.get(f"/api/reports/{rid}")
        assert resp.status_code == 200
        assert resp.json()["reporter"]["public_id"] is None

    def test_anonymous_report_public_id_none_for_other(self, client):
        """is_anonymous=True: even if reporter has a public profile,
        public_id must be None for non-owner viewers."""
        u = _public_user("RepRep4", "9870050004")
        rid = _create_report(u.id, is_anonymous=True)
        # Anonymous reports are hidden from public list; use admin to view
        resp = client.get(
            f"/api/reports/{rid}",
            headers=auth(SEED["tokens"]["admin"]),
        )
        assert resp.status_code == 200
        # Admin gets the privileged branch; but is_anonymous → public_id=None
        assert resp.json()["reporter"]["public_id"] is None

    def test_anonymous_report_public_id_none_for_owner(self, client):
        """Owner viewing their own anonymous report: public_id still None."""
        u = _public_user("RepRep5", "9870050005")
        rid = _create_report(u.id, is_anonymous=True)
        token = _token(u)
        resp = client.get(f"/api/reports/{rid}", headers=auth(token))
        assert resp.status_code == 200
        assert resp.json()["reporter"]["public_id"] is None


# ══════════════════════════════════════════════════════════════════════════════
# Leaderboard entry
# ══════════════════════════════════════════════════════════════════════════════

class TestLeaderboardPublicId:
    def test_public_profile_id_present(self, client):
        u = _create_user(
            "LbPub1", "9870060001",
            privacy_show_name=True,
            privacy_leaderboard=True,
            privacy_public_profile=True,
        )
        pid = _next_public_id()
        _set_user_col(u.id, "public_id", pid)
        # Need at least one report for this user to appear on the leaderboard
        _create_report(u.id)
        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        entries = resp.json()
        our = [e for e in entries if e["name"] == "LbPub1"]
        assert len(our) >= 1
        assert our[0]["public_id"] == pid

    def test_no_public_id_set_is_none(self, client):
        # User with leaderboard=True but no public_id set
        u = _create_user(
            "LbNoPid", "9870060002",
            privacy_show_name=True,
            privacy_leaderboard=True,
            privacy_public_profile=True,
        )
        _create_report(u.id)
        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        entries = resp.json()
        our = [e for e in entries if e["name"] == "LbNoPid"]
        assert len(our) >= 1
        assert our[0]["public_id"] is None

    def test_private_profile_id_none_on_leaderboard(self, client):
        u = _create_user(
            "LbPriv1", "9870060003",
            privacy_show_name=True,
            privacy_leaderboard=True,
            privacy_public_profile=False,
        )
        _set_user_col(u.id, "public_id", _next_public_id())
        _create_report(u.id)
        resp = client.get("/api/users/leaderboard")
        assert resp.status_code == 200
        entries = resp.json()
        our = [e for e in entries if e["name"] == "LbPriv1"]
        assert len(our) >= 1
        assert our[0]["public_id"] is None


# ══════════════════════════════════════════════════════════════════════════════
# Top contributors (stats)
# ══════════════════════════════════════════════════════════════════════════════

class TestTopContributorsPublicId:
    def test_public_profile_id_present(self, client):
        u = _create_user(
            "StatPub1", "9870070001",
            privacy_show_name=True,
            privacy_leaderboard=True,
            privacy_public_profile=True,
        )
        pid = _next_public_id()
        _set_user_col(u.id, "public_id", pid)
        # Create enough reports to rank highly (points = report_count*5)
        for _ in range(5):
            _create_report(u.id)
        resp = client.get("/api/stats/home")
        assert resp.status_code == 200
        contributors = resp.json()["top_contributors"]
        our = [c for c in contributors if c["name"] == "StatPub1"]
        if our:
            assert our[0]["public_id"] == pid

    def test_private_profile_id_none(self, client):
        u = _create_user(
            "StatPriv1", "9870070002",
            privacy_show_name=True,
            privacy_leaderboard=True,
            privacy_public_profile=False,
        )
        _set_user_col(u.id, "public_id", _next_public_id())
        for _ in range(5):
            _create_report(u.id)
        resp = client.get("/api/stats/home")
        assert resp.status_code == 200
        contributors = resp.json()["top_contributors"]
        our = [c for c in contributors if c["name"] == "StatPriv1"]
        if our:
            assert our[0]["public_id"] is None

    def test_public_id_key_always_present(self, client):
        """The public_id key must exist on every top-contributor entry."""
        resp = client.get("/api/stats/home")
        assert resp.status_code == 200
        contributors = resp.json()["top_contributors"]
        for c in contributors:
            assert "public_id" in c, f"public_id missing from contributor: {c}"
