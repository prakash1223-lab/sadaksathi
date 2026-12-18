"""
Tests for Task G: avatar_url in top_contributors from GET /api/stats/home.

Covers:
  - Leaderboard-opted-in user with an avatar and privacy_show_name=True:
    avatar_url is present in the top_contributors entry.
  - Same user with privacy_show_name=False: avatar_url is null.
    (privacy_show_name=False also makes the user ineligible for the leaderboard,
    so we verify avatar_url_for behaviour directly for that case.)
  - Same user with privacy_anonymous=True: avatar_url is null.
  - User without an avatar: avatar_url is null.
"""

import os
import sqlite3
import sys
from datetime import datetime, timezone, timedelta

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password  # noqa: E402
from core.limiter import user_limiter, ip_limiter  # noqa: E402
from core.privacy import avatar_url_for  # noqa: E402
from models.user import User  # noqa: E402
from models.report import Report  # noqa: E402

TEST_DB = os.path.join(BACKEND, "tests", "test_sadaksathi.db")

_CREATED_USERS: list = []
_CREATED_REPORTS: list = []


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, **kw) -> "User":
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@statsav.test",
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


def _create_report(reporter_id: int, **kw) -> int:
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        defaults = dict(
            title="Stats avatar test report",
            description="A test report",
            latitude=27.6900,
            longitude=85.3000,
            severity="minor",
            status="fixed",
            category="roads",
            subcategory="pothole",
            upvotes=5,
            fixed_at=now - timedelta(hours=1),
            created_at=now - timedelta(hours=2),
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


def _set_avatar(user_id: int, url):
    conn = sqlite3.connect(TEST_DB)
    if url is None:
        conn.execute("UPDATE users SET avatar_url=NULL WHERE id=?", (user_id,))
    else:
        conn.execute("UPDATE users SET avatar_url=? WHERE id=?", (url, user_id))
    conn.commit()
    conn.close()


def _user_obj(user_id: int) -> "User":
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == user_id).first()
        db.expunge(u)
        return u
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
        if _CREATED_REPORTS:
            from models.upvote import Upvote
            from models.comment import Comment
            db.query(Upvote).filter(Upvote.report_id.in_(_CREATED_REPORTS)).delete(
                synchronize_session=False
            )
            db.query(Comment).filter(Comment.report_id.in_(_CREATED_REPORTS)).delete(
                synchronize_session=False
            )
            db.query(Report).filter(Report.id.in_(_CREATED_REPORTS)).delete(
                synchronize_session=False
            )
        if _CREATED_USERS:
            db.query(User).filter(User.id.in_(_CREATED_USERS)).delete(
                synchronize_session=False
            )
        db.commit()
    finally:
        db.close()


# ── Helper: find a contributor entry by user id via the endpoint ──────────────

def _get_top_contributors(client):
    resp = client.get("/api/stats/home")
    assert resp.status_code == 200
    return resp.json().get("top_contributors", [])


# ── Tests ─────────────────────────────────────────────────────────────────────

class TestTopContributorAvatarPresent:
    """Leaderboard-opted-in user with avatar and privacy_show_name=True."""

    def test_avatar_url_in_top_contributors(self, client):
        u = _create_user(
            "StatsAvA1", "9770100001",
            privacy_leaderboard=True,
            privacy_show_name=True,
        )
        _set_avatar(u.id, "https://example.com/sa1.jpg")
        # Give them a report this calendar month with high upvotes to ensure top-3 placement
        _create_report(u.id, upvotes=999)

        contributors = _get_top_contributors(client)
        label = u.display_name or u.name
        match = [c for c in contributors if c.get("name") == label]
        assert len(match) >= 1, (
            f"User '{label}' not found in top_contributors; got: {[c['name'] for c in contributors]}"
        )
        assert match[0]["avatar_url"] == "https://example.com/sa1.jpg"


class TestTopContributorAvatarShowNameFalse:
    """privacy_show_name=False hides avatar (tested via avatar_url_for directly,
    since the leaderboard filter excludes users with show_name=False)."""

    def test_avatar_url_for_returns_null_when_show_name_false(self):
        u = _create_user(
            "StatsAvB1", "9770200001",
            privacy_leaderboard=True,
            privacy_show_name=False,
        )
        _set_avatar(u.id, "https://example.com/sb1.jpg")
        user_obj = _user_obj(u.id)
        # viewer=None (public) with privacy_show_name=False → None
        assert avatar_url_for(user_obj, None) is None


class TestTopContributorAvatarPrivacyAnonymous:
    """privacy_anonymous=True hides avatar for public viewer (viewer=None)."""

    def test_avatar_url_for_returns_null_when_anonymous(self):
        u = _create_user(
            "StatsAvC1", "9770300001",
            privacy_leaderboard=True,
            privacy_show_name=True,
            privacy_anonymous=True,
        )
        _set_avatar(u.id, "https://example.com/sc1.jpg")
        user_obj = _user_obj(u.id)
        assert avatar_url_for(user_obj, None) is None


class TestTopContributorNoAvatar:
    """User without an avatar: avatar_url is null in top_contributors."""

    def test_avatar_url_null_when_no_avatar(self, client):
        u = _create_user(
            "StatsAvD1", "9770400001",
            privacy_leaderboard=True,
            privacy_show_name=True,
        )
        # No avatar set — stays NULL
        # Give high upvotes to ensure top-3 placement
        _create_report(u.id, upvotes=1000)

        contributors = _get_top_contributors(client)
        label = u.display_name or u.name
        match = [c for c in contributors if c.get("name") == label]
        assert len(match) >= 1, (
            f"User '{label}' not found in top_contributors; got: {[c['name'] for c in contributors]}"
        )
        assert match[0]["avatar_url"] is None
