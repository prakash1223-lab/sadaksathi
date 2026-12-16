"""
Tests for Task B2: avatar_url returned in auth and settings owner responses.

Covers:
  - GET /auth/me returns avatar_url for a user who has one
  - POST /auth/login response user.avatar_url returns it
  - GET /settings/profile returns avatar_url
  - PATCH /settings/profile returns avatar_url
  - all four return None when user has no avatar (no error)
  - GET /auth/me for user A never contains user B's avatar_url
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from models.user import User  # noqa: E402


# ── Helpers ───────────────────────────────────────────────────────────────────

def _create_user(name: str, phone: str, avatar_url: str = None) -> int:
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@b2.test",
            hashed_password=hash_password("secret123"),
            avatar_url=avatar_url,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _set_avatar(user_id: int, url: str):
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == user_id).first()
        if u:
            u.avatar_url = url
            db.commit()
    finally:
        db.close()


# ── Users with avatar ─────────────────────────────────────────────────────────

class TestAvatarPresentInOwnerResponses:
    def test_me_returns_avatar_url(self, client):
        uid = _create_user("B2Me1", "9866600001", "https://cdn.example.com/av1.jpg")
        token = create_access_token({"sub": str(uid)})
        resp = client.get("/api/auth/me", headers=auth(token))
        assert resp.status_code == 200, resp.text
        assert resp.json()["avatar_url"] == "https://cdn.example.com/av1.jpg"

    def test_login_response_includes_avatar_url(self, client):
        _create_user("B2Login1", "9866600002", "https://cdn.example.com/av2.jpg")
        resp = client.post("/api/auth/login", json={"phone": "9866600002", "password": "secret123"})
        assert resp.status_code == 200, resp.text
        assert resp.json()["user"]["avatar_url"] == "https://cdn.example.com/av2.jpg"

    def test_settings_get_profile_returns_avatar_url(self, client):
        uid = _create_user("B2Set1", "9866600003", "https://cdn.example.com/av3.jpg")
        token = create_access_token({"sub": str(uid)})
        resp = client.get("/api/settings/profile", headers=auth(token))
        assert resp.status_code == 200, resp.text
        assert resp.json()["avatar_url"] == "https://cdn.example.com/av3.jpg"

    def test_settings_patch_profile_returns_avatar_url(self, client):
        uid = _create_user("B2Patch1", "9866600004", "https://cdn.example.com/av4.jpg")
        token = create_access_token({"sub": str(uid)})
        resp = client.patch(
            "/api/settings/profile",
            json={"name": "B2Patch1 Updated"},
            headers=auth(token),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["avatar_url"] == "https://cdn.example.com/av4.jpg"


# ── Users without avatar ──────────────────────────────────────────────────────

class TestAvatarNullWhenNotSet:
    def test_me_returns_null_avatar_url(self, client):
        uid = _create_user("B2MeNull", "9866600011")
        token = create_access_token({"sub": str(uid)})
        resp = client.get("/api/auth/me", headers=auth(token))
        assert resp.status_code == 200, resp.text
        assert resp.json()["avatar_url"] is None

    def test_login_null_avatar_url(self, client):
        _create_user("B2LoginNull", "9866600012")
        resp = client.post("/api/auth/login", json={"phone": "9866600012", "password": "secret123"})
        assert resp.status_code == 200, resp.text
        assert resp.json()["user"]["avatar_url"] is None

    def test_settings_get_profile_null_avatar(self, client):
        uid = _create_user("B2SetNull", "9866600013")
        token = create_access_token({"sub": str(uid)})
        resp = client.get("/api/settings/profile", headers=auth(token))
        assert resp.status_code == 200, resp.text
        assert resp.json()["avatar_url"] is None

    def test_settings_patch_profile_null_avatar(self, client):
        uid = _create_user("B2PatchNull", "9866600014")
        token = create_access_token({"sub": str(uid)})
        resp = client.patch(
            "/api/settings/profile",
            json={"name": "B2PatchNull Updated"},
            headers=auth(token),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["avatar_url"] is None


# ── Isolation: user A cannot see user B's avatar via /auth/me ─────────────────

class TestAvatarIsolation:
    def test_me_does_not_return_other_users_avatar(self, client):
        uid_a = _create_user("B2IsoA", "9866600021", "https://cdn.example.com/a.jpg")
        uid_b = _create_user("B2IsoB", "9866600022", "https://cdn.example.com/b.jpg")

        token_a = create_access_token({"sub": str(uid_a)})
        token_b = create_access_token({"sub": str(uid_b)})

        resp_a = client.get("/api/auth/me", headers=auth(token_a))
        resp_b = client.get("/api/auth/me", headers=auth(token_b))

        assert resp_a.json()["avatar_url"] == "https://cdn.example.com/a.jpg"
        assert resp_b.json()["avatar_url"] == "https://cdn.example.com/b.jpg"
        # Cross-check: A's response must not contain B's URL
        assert resp_a.json()["avatar_url"] != resp_b.json()["avatar_url"]
