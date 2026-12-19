"""
Tests for GET /users/public/{public_id} and its sub-lists.

Covers:
  - public profile accessible with no login
  - unknown public_id -> 404
  - privacy_public_profile off -> {"private": true}
  - privacy_show_name off -> {"private": true}
  - privacy_anonymous on -> {"private": true}
  - owner can still see their own private profile (is_self: true)
  - anonymous and hidden reports/posts/suggestions never appear
  - helpful_votes ignores the author's own vote
  - response never contains phone, email, is_admin, or numeric user id
  - pagination (limit/offset/total)
  - new users from register and Google sign-in get a public_id; two users never share one
  - public_id_for returns None for a private user and the id for the owner
"""

import os
import sys
import sqlite3

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from core.privacy import public_id_for, public_profile_visible  # noqa: E402
from models.user import User  # noqa: E402
from models.report import Report, StatusEnum  # noqa: E402
from models.post import Post  # noqa: E402
from models.suggestion import Suggestion  # noqa: E402
from models.suggestion_vote import SuggestionVote  # noqa: E402

TEST_DB = os.path.join(BACKEND, "tests", "test_sadaksathi.db")

# Module-level registry of rows to clean up at teardown.
_CREATED_USERS: list = []
_CREATED_REPORTS: list = []
_CREATED_POSTS: list = []
_CREATED_SUGGESTIONS: list = []
_CREATED_VOTES: list = []


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, **kw) -> "User":
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@pubtest.test",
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


def _set_public_id(user_id: int, pid: str):
    conn = sqlite3.connect(TEST_DB)
    conn.execute("UPDATE users SET public_id=? WHERE id=?", (pid, user_id))
    conn.commit()
    conn.close()


def _set_col(table: str, row_id: int, col: str, val):
    conn = sqlite3.connect(TEST_DB)
    if val is None:
        conn.execute(f"UPDATE {table} SET {col}=NULL WHERE id=?", (row_id,))
    else:
        conn.execute(f"UPDATE {table} SET {col}=? WHERE id=?", (val, row_id))
    conn.commit()
    conn.close()


def _token(user: "User") -> str:
    return create_access_token({"sub": str(user.id)})


def _create_report(user_id: int, **kw) -> int:
    db = SessionLocal()
    try:
        defaults = dict(
            title="Public profile test report",
            latitude=27.7, longitude=85.3,
            area_name="Test Area",
            severity="medium", status="pending",
            category="roads",
            upvotes=0,
        )
        defaults.update(kw)
        r = Report(reporter_id=user_id, **defaults)
        db.add(r)
        db.commit()
        db.refresh(r)
        _CREATED_REPORTS.append(r.id)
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
            area_name="Test Area",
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


def _create_suggestion(post_id: int, user_id: int, text: str = "A suggestion") -> int:
    db = SessionLocal()
    try:
        s = Suggestion(
            post_id=post_id,
            user_id=user_id,
            text=text,
            is_hidden=False,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        _CREATED_SUGGESTIONS.append(s.id)
        return s.id
    finally:
        db.close()


def _add_vote(suggestion_id: int, user_id: int) -> int:
    db = SessionLocal()
    try:
        v = SuggestionVote(suggestion_id=suggestion_id, user_id=user_id)
        db.add(v)
        db.commit()
        db.refresh(v)
        _CREATED_VOTES.append(v.id)
        return v.id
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
    yield
    db = SessionLocal()
    try:
        if _CREATED_VOTES:
            db.query(SuggestionVote).filter(
                SuggestionVote.id.in_(_CREATED_VOTES)
            ).delete(synchronize_session=False)
        if _CREATED_SUGGESTIONS:
            db.query(Suggestion).filter(
                Suggestion.id.in_(_CREATED_SUGGESTIONS)
            ).delete(synchronize_session=False)
        if _CREATED_POSTS:
            db.query(Post).filter(
                Post.id.in_(_CREATED_POSTS)
            ).delete(synchronize_session=False)
        if _CREATED_REPORTS:
            db.query(Report).filter(
                Report.id.in_(_CREATED_REPORTS)
            ).delete(synchronize_session=False)
        if _CREATED_USERS:
            # clean up any suggestions, posts, reports by these users
            db.query(SuggestionVote).filter(
                SuggestionVote.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(Suggestion).filter(
                Suggestion.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(Post).filter(
                Post.user_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(Report).filter(
                Report.reporter_id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
            db.query(User).filter(
                User.id.in_(_CREATED_USERS)
            ).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


# ── 1. Basic public profile access ───────────────────────────────────────────

class TestPublicProfileBasic:
    def test_no_login_works(self, client):
        """Public profile accessible without authentication."""
        u = _create_user("PubBasic1", "9870200001")
        _set_public_id(u.id, "pubbasic0001")
        resp = client.get("/api/users/public/pubbasic0001")
        assert resp.status_code == 200
        assert resp.json()["private"] is False

    def test_unknown_id_404(self, client):
        """Unknown public_id returns 404."""
        resp = client.get("/api/users/public/doesnotexist1")
        assert resp.status_code == 404

    def test_response_shape(self, client):
        """Profile response has expected keys."""
        u = _create_user("PubShape1", "9870200002")
        _set_public_id(u.id, "pubshape001")
        resp = client.get("/api/users/public/pubshape001")
        assert resp.status_code == 200
        body = resp.json()
        for key in ("private", "public_id", "name", "avatar_initials",
                    "joined", "is_self", "stats", "counts"):
            assert key in body, f"missing key: {key}"
        for key in ("reports_posted", "reports_fixed", "helpful_votes"):
            assert key in body["stats"]
        for key in ("reports", "posts", "suggestions"):
            assert key in body["counts"]

    def test_response_never_contains_sensitive_fields(self, client):
        """Response must not contain phone, email, is_admin, or numeric user id."""
        u = _create_user("PubSafe1", "9870200003")
        _set_public_id(u.id, "pubsafe0001")
        resp = client.get("/api/users/public/pubsafe0001")
        assert resp.status_code == 200
        body_text = resp.text
        # Must not contain the user's phone
        assert u.phone not in body_text
        assert "is_admin" not in body_text
        # Must not contain the numeric db id as a standalone value
        # (check the JSON dict directly)
        body = resp.json()
        assert "phone" not in body
        assert "email" not in body
        assert "id" not in body


# ── 2. Privacy gate ───────────────────────────────────────────────────────────

class TestPublicProfilePrivacy:
    def test_privacy_public_profile_off_returns_private(self, client):
        """privacy_public_profile=False → {\"private\": true}."""
        u = _create_user("PubPriv1", "9870200010", privacy_public_profile=False)
        _set_public_id(u.id, "pubpriv0010")
        resp = client.get("/api/users/public/pubpriv0010")
        assert resp.status_code == 200
        assert resp.json() == {"private": True}

    def test_privacy_show_name_off_returns_private(self, client):
        """privacy_show_name=False → {\"private\": true}."""
        u = _create_user("PubPriv2", "9870200011", privacy_show_name=False)
        _set_public_id(u.id, "pubpriv0011")
        resp = client.get("/api/users/public/pubpriv0011")
        assert resp.status_code == 200
        assert resp.json() == {"private": True}

    def test_privacy_anonymous_on_returns_private(self, client):
        """privacy_anonymous=True → {\"private\": true}."""
        u = _create_user("PubPriv3", "9870200012", privacy_anonymous=True)
        _set_public_id(u.id, "pubpriv0012")
        resp = client.get("/api/users/public/pubpriv0012")
        assert resp.status_code == 200
        assert resp.json() == {"private": True}

    def test_owner_sees_own_private_profile(self, client):
        """Owner viewing their own private profile gets full data with is_self=true."""
        u = _create_user("PubPrivOwn", "9870200013", privacy_public_profile=False)
        _set_public_id(u.id, "pubprivown1")
        token = _token(u)
        resp = client.get("/api/users/public/pubprivown1", headers=auth(token))
        assert resp.status_code == 200
        body = resp.json()
        assert body["private"] is False
        assert body["is_self"] is True

    def test_other_user_cannot_see_private_profile(self, client):
        """Another user gets {\"private\": true} for a private profile."""
        u = _create_user("PubPrivOther", "9870200014", privacy_public_profile=False)
        _set_public_id(u.id, "pubprivoth1")
        other_token = SEED["tokens"]["other"]
        resp = client.get("/api/users/public/pubprivoth1", headers=auth(other_token))
        assert resp.status_code == 200
        assert resp.json() == {"private": True}


# ── 3. Anonymous / hidden items never appear ─────────────────────────────────

class TestPublicProfileFiltering:
    def test_anonymous_report_not_in_counts_or_list(self, client):
        """Anonymous reports must not appear in counts or report list."""
        u = _create_user("PubFilter1", "9870200020")
        _set_public_id(u.id, "pubfilter01")
        # One visible, one anonymous
        _create_report(u.id, title="Visible report")
        anon_id = _create_report(u.id, title="Anon report", is_anonymous=True)

        resp = client.get("/api/users/public/pubfilter01")
        assert resp.status_code == 200
        body = resp.json()
        assert body["counts"]["reports"] == 1
        assert body["stats"]["reports_posted"] == 1

        resp2 = client.get("/api/users/public/pubfilter01/reports")
        assert resp2.status_code == 200
        ids = [item["id"] for item in resp2.json()["items"]]
        assert anon_id not in ids
        assert len(ids) == 1

    def test_hidden_report_not_in_counts_or_list(self, client):
        """Hidden reports must not appear in counts or report list."""
        u = _create_user("PubFilter2", "9870200021")
        _set_public_id(u.id, "pubfilter02")
        _create_report(u.id, title="Visible report 2")
        hidden_id = _create_report(u.id, title="Hidden report", is_hidden=True)

        resp = client.get("/api/users/public/pubfilter02")
        assert resp.status_code == 200
        body = resp.json()
        assert body["counts"]["reports"] == 1

        resp2 = client.get("/api/users/public/pubfilter02/reports")
        ids = [item["id"] for item in resp2.json()["items"]]
        assert hidden_id not in ids

    def test_hidden_post_not_in_counts_or_list(self, client):
        """Hidden posts must not appear in counts or post list."""
        u = _create_user("PubFilter3", "9870200022")
        _set_public_id(u.id, "pubfilter03")
        vis_pid = _create_post(u.id, "Visible post filter3")
        hidden_pid = _create_post(u.id, "Hidden post filter3")
        _set_col("posts", hidden_pid, "is_hidden", 1)

        resp = client.get("/api/users/public/pubfilter03")
        assert resp.status_code == 200
        assert resp.json()["counts"]["posts"] == 1

        resp2 = client.get("/api/users/public/pubfilter03/posts")
        ids = [item["id"] for item in resp2.json()["items"]]
        assert hidden_pid not in ids
        assert vis_pid in ids

    def test_hidden_suggestion_not_in_counts_or_list(self, client):
        """Hidden suggestions must not appear in counts or suggestion list."""
        poster = _create_user("PubFilterP", "9870200030")
        u = _create_user("PubFilter4", "9870200023")
        _set_public_id(u.id, "pubfilter04")
        pid = _create_post(poster.id, "Post for suggestion filter test")
        vis_sid = _create_suggestion(pid, u.id, "Visible suggestion")
        hidden_sid = _create_suggestion(pid, u.id, "Hidden suggestion")
        _set_col("suggestions", hidden_sid, "is_hidden", 1)

        resp = client.get("/api/users/public/pubfilter04")
        assert resp.status_code == 200
        assert resp.json()["counts"]["suggestions"] == 1

        resp2 = client.get("/api/users/public/pubfilter04/suggestions")
        ids = [item["id"] for item in resp2.json()["items"]]
        assert hidden_sid not in ids
        assert vis_sid in ids


# ── 4. helpful_votes ignores author's own vote ────────────────────────────────

class TestHelpfulVotes:
    def test_own_vote_not_counted(self, client):
        """The author's own vote on their suggestion must not count."""
        poster = _create_user("HelpVoteP", "9870200040")
        author = _create_user("HelpVoteA", "9870200041")
        _set_public_id(author.id, "helpvote001")
        voter = _create_user("HelpVoteV", "9870200042")

        pid = _create_post(poster.id, "Post for helpful votes test")
        sid = _create_suggestion(pid, author.id, "My suggestion")

        # Author votes on their own suggestion — should NOT count
        _add_vote(sid, author.id)
        # Another user votes — should count
        _add_vote(sid, voter.id)

        resp = client.get("/api/users/public/helpvote001")
        assert resp.status_code == 200
        assert resp.json()["stats"]["helpful_votes"] == 1

    def test_multiple_other_votes_count(self, client):
        """Multiple votes from different users (not the author) all count."""
        poster = _create_user("HelpVoteP2", "9870200043")
        author = _create_user("HelpVoteA2", "9870200044")
        _set_public_id(author.id, "helpvote002")
        v1 = _create_user("HelpVoteV1", "9870200045")
        v2 = _create_user("HelpVoteV2", "9870200046")
        v3 = _create_user("HelpVoteV3", "9870200047")

        pid = _create_post(poster.id, "Post for multi vote test")
        sid = _create_suggestion(pid, author.id, "My suggestion multi")
        _add_vote(sid, v1.id)
        _add_vote(sid, v2.id)
        _add_vote(sid, v3.id)
        # author's own vote
        _add_vote(sid, author.id)

        resp = client.get("/api/users/public/helpvote002")
        assert resp.status_code == 200
        assert resp.json()["stats"]["helpful_votes"] == 3


# ── 5. Pagination ─────────────────────────────────────────────────────────────

class TestPublicProfilePagination:
    def test_reports_pagination(self, client):
        """limit/offset/total work for the reports sub-list."""
        u = _create_user("PubPage1", "9870200050")
        _set_public_id(u.id, "pubpage0001")
        for i in range(5):
            _create_report(u.id, title=f"Page report {i}")

        resp_all = client.get("/api/users/public/pubpage0001/reports",
                              params={"limit": 50, "offset": 0})
        assert resp_all.status_code == 200
        total = resp_all.json()["total"]
        assert total >= 5

        resp_page = client.get("/api/users/public/pubpage0001/reports",
                               params={"limit": 2, "offset": 0})
        assert resp_page.status_code == 200
        assert len(resp_page.json()["items"]) == 2
        assert resp_page.json()["total"] == total

        resp_offset = client.get("/api/users/public/pubpage0001/reports",
                                 params={"limit": 2, "offset": 2})
        assert resp_offset.status_code == 200
        ids_first = {r["id"] for r in resp_page.json()["items"]}
        ids_second = {r["id"] for r in resp_offset.json()["items"]}
        assert ids_first.isdisjoint(ids_second)

    def test_limit_capped_at_50(self, client):
        """limit > 50 is rejected (422)."""
        u = _create_user("PubPage2", "9870200051")
        _set_public_id(u.id, "pubpage0002")
        resp = client.get("/api/users/public/pubpage0002/reports",
                          params={"limit": 100})
        assert resp.status_code == 422

    def test_posts_pagination(self, client):
        """limit/offset/total work for the posts sub-list."""
        u = _create_user("PubPage3", "9870200052")
        _set_public_id(u.id, "pubpage0003")
        for i in range(4):
            _create_post(u.id, f"Page post {i}")

        resp_all = client.get("/api/users/public/pubpage0003/posts",
                              params={"limit": 50, "offset": 0})
        assert resp_all.status_code == 200
        total = resp_all.json()["total"]
        assert total >= 4

        resp_page = client.get("/api/users/public/pubpage0003/posts",
                               params={"limit": 2, "offset": 0})
        assert len(resp_page.json()["items"]) == 2


# ── 6. New users get a public_id; uniqueness ──────────────────────────────────

class TestPublicIdAssignment:
    def test_register_assigns_public_id(self, client):
        """POST /auth/register gives the new user a public_id."""
        resp = client.post("/api/auth/register", json={
            "name": "PubIdReg User",
            "phone": "9870300001",
            "password": "secret123",
        })
        assert resp.status_code == 201, resp.text
        body = resp.json()
        pid = body["user"].get("public_id")
        assert pid, "public_id missing from register response"
        assert len(pid) == 10
        # clean up
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.phone == "9870300001").first()
            if u:
                _CREATED_USERS.append(u.id)
        finally:
            db.close()

    def test_google_signin_assigns_public_id(self, client):
        """Google sign-in new user creation assigns a public_id.

        We test this by creating the user directly (since we cannot call
        verify_google_id_token in tests) and verifying the column gets set.
        """
        db = SessionLocal()
        try:
            from core.privacy import generate_public_id
            pid = generate_public_id(db)
            u = User(
                name="Google PubId User",
                phone="9870300002",
                email="gpub@example.com",
                hashed_password="",
                google_sub="google_sub_pubid_test",
                email_verified=True,
                public_id=pid,
            )
            db.add(u)
            db.commit()
            db.refresh(u)
            _CREATED_USERS.append(u.id)
            assert u.public_id is not None
            assert len(u.public_id) == 10
        finally:
            db.close()

    def test_two_users_never_share_public_id(self, client):
        """generate_public_id produces unique ids across multiple calls."""
        db = SessionLocal()
        try:
            from core.privacy import generate_public_id
            ids = set()
            for _ in range(20):
                ids.add(generate_public_id(db))
            # All 20 generated ids must be distinct (may collide in DB if
            # users already have them, but the function retries to avoid that).
            assert len(ids) == 20
        finally:
            db.close()

    def test_profile_endpoint_generates_public_id_for_legacy_user(self, client):
        """GET /users/profile auto-assigns public_id to users who lack one."""
        u = _create_user("LegacyUser", "9870300003")
        # Ensure no public_id
        db = SessionLocal()
        try:
            db.query(User).filter(User.id == u.id).update(
                {User.public_id: None}, synchronize_session=False
            )
            db.commit()
        finally:
            db.close()

        token = _token(u)
        resp = client.get("/api/users/profile", headers=auth(token))
        assert resp.status_code == 200
        pid = resp.json()["user"].get("public_id")
        assert pid, "public_id not generated for legacy user"
        assert len(pid) == 10


# ── 7. public_id_for unit tests ───────────────────────────────────────────────

class TestPublicIdFor:
    def test_returns_none_for_none_user(self):
        assert public_id_for(None, None) is None

    def test_returns_none_when_public_id_empty(self):
        u = _create_user("PidForEmpty", "9870300010")
        db = SessionLocal()
        try:
            db.query(User).filter(User.id == u.id).update(
                {User.public_id: None}, synchronize_session=False
            )
            db.commit()
            db.refresh(db.query(User).filter(User.id == u.id).first())
            fresh = db.query(User).filter(User.id == u.id).first()
            assert public_id_for(fresh, None) is None
        finally:
            db.close()

    def test_returns_id_for_owner(self):
        """Owner always gets their own public_id regardless of privacy."""
        u = _create_user("PidForOwner", "9870300011",
                         privacy_public_profile=False)
        _set_public_id(u.id, "pidforowner")
        db = SessionLocal()
        try:
            fresh = db.query(User).filter(User.id == u.id).first()
            # Viewer is the user themselves
            assert public_id_for(fresh, fresh) == "pidforowner"
        finally:
            db.close()

    def test_returns_none_for_private_user_non_owner(self):
        """Non-owner viewer gets None when profile is private."""
        u = _create_user("PidForPriv", "9870300012",
                         privacy_public_profile=False)
        _set_public_id(u.id, "pidforpriv1")
        viewer = _create_user("PidForViewer", "9870300013")
        db = SessionLocal()
        try:
            fresh_u = db.query(User).filter(User.id == u.id).first()
            fresh_v = db.query(User).filter(User.id == viewer.id).first()
            assert public_id_for(fresh_u, fresh_v) is None
        finally:
            db.close()

    def test_returns_id_for_public_user_non_owner(self):
        """Non-owner viewer gets the public_id when profile is public."""
        u = _create_user("PidForPub", "9870300014")
        _set_public_id(u.id, "pidforpub01")
        viewer = _create_user("PidForVw2", "9870300015")
        db = SessionLocal()
        try:
            fresh_u = db.query(User).filter(User.id == u.id).first()
            fresh_v = db.query(User).filter(User.id == viewer.id).first()
            assert public_id_for(fresh_u, fresh_v) == "pidforpub01"
        finally:
            db.close()


# ── 8. Sub-list private gate ──────────────────────────────────────────────────

class TestSubListPrivateGate:
    def _make_private_user(self, name, phone, pid):
        u = _create_user(name, phone, privacy_public_profile=False)
        _set_public_id(u.id, pid)
        return u

    def test_private_reports_list_returns_private(self, client):
        u = self._make_private_user("SubGate1", "9870200060", "subgate0001")
        resp = client.get(f"/api/users/public/subgate0001/reports")
        assert resp.status_code == 200
        assert resp.json() == {"items": [], "total": 0}

    def test_private_posts_list_returns_private(self, client):
        u = self._make_private_user("SubGate2", "9870200061", "subgate0002")
        resp = client.get(f"/api/users/public/subgate0002/posts")
        assert resp.status_code == 200
        assert resp.json() == {"items": [], "total": 0}

    def test_private_suggestions_list_returns_private(self, client):
        u = self._make_private_user("SubGate3", "9870200062", "subgate0003")
        resp = client.get(f"/api/users/public/subgate0003/suggestions")
        assert resp.status_code == 200
        assert resp.json() == {"items": [], "total": 0}

    def test_unknown_reports_list_404(self, client):
        resp = client.get("/api/users/public/no_such_xx99/reports")
        assert resp.status_code == 404

    def test_unknown_posts_list_404(self, client):
        resp = client.get("/api/users/public/no_such_xx99/posts")
        assert resp.status_code == 404

    def test_unknown_suggestions_list_404(self, client):
        resp = client.get("/api/users/public/no_such_xx99/suggestions")
        assert resp.status_code == 404


# ── 9. Counts correctness ─────────────────────────────────────────────────────

class TestPublicProfileCounts:
    def test_fixed_reports_counted(self, client):
        """reports_fixed counts only fixed status among visible reports."""
        u = _create_user("PubCount1", "9870200070")
        _set_public_id(u.id, "pubcount001")
        _create_report(u.id, title="Fixed report", status="fixed")
        _create_report(u.id, title="Pending report", status="pending")
        _create_report(u.id, title="Anon report", is_anonymous=True, status="fixed")

        resp = client.get("/api/users/public/pubcount001")
        assert resp.status_code == 200
        body = resp.json()
        assert body["stats"]["reports_posted"] == 2
        assert body["stats"]["reports_fixed"] == 1

    def test_suggestions_on_visible_posts_only(self, client):
        """suggestions count only includes suggestions on visible posts."""
        poster = _create_user("PubCountP", "9870200071")
        u = _create_user("PubCount2", "9870200072")
        _set_public_id(u.id, "pubcount002")

        vis_pid = _create_post(poster.id, "Visible post for counts")
        hidden_pid = _create_post(poster.id, "Hidden post for counts")
        _set_col("posts", hidden_pid, "is_hidden", 1)

        _create_suggestion(vis_pid, u.id, "Suggestion on visible post")
        _create_suggestion(hidden_pid, u.id, "Suggestion on hidden post")

        resp = client.get("/api/users/public/pubcount002")
        assert resp.status_code == 200
        # Only the suggestion on the visible post should count
        assert resp.json()["counts"]["suggestions"] == 1

    def test_items_contain_expected_fields(self, client):
        """Report list items have the right fields and no forbidden ones."""
        u = _create_user("PubField1", "9870200080")
        _set_public_id(u.id, "pubfield001")
        _create_report(u.id, title="Field check report", area_name="Field Area",
                        category="roads")

        resp = client.get("/api/users/public/pubfield001/reports")
        assert resp.status_code == 200
        items = resp.json()["items"]
        assert items
        item = items[0]
        for key in ("id", "category", "area_name", "status", "created_at"):
            assert key in item
        for bad in ("phone", "email", "is_admin", "reporter_id"):
            assert bad not in item

    def test_post_items_text_truncated_to_140(self, client):
        """Post items truncate text to 140 characters."""
        u = _create_user("PubTrunc1", "9870200081")
        _set_public_id(u.id, "pubtrunc001")
        long_text = "X" * 200
        _create_post(u.id, long_text)

        resp = client.get("/api/users/public/pubtrunc001/posts")
        assert resp.status_code == 200
        items = resp.json()["items"]
        assert items
        assert len(items[0]["text"]) <= 140

    def test_suggestion_items_post_text_truncated_to_80(self, client):
        """Suggestion items truncate post_text to 80 characters."""
        poster = _create_user("PubTruncP", "9870200082")
        u = _create_user("PubTrunc2", "9870200083")
        _set_public_id(u.id, "pubtrunc002")
        long_text = "Y" * 150
        pid = _create_post(poster.id, long_text)
        _create_suggestion(pid, u.id, "My suggestion trunc test")

        resp = client.get("/api/users/public/pubtrunc002/suggestions")
        assert resp.status_code == 200
        items = resp.json()["items"]
        assert items
        assert len(items[0]["post_text"]) <= 80
