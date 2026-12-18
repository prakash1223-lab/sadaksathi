"""
Tests for the POST /auth/google endpoint and related changes.

Mocking strategy
----------------
- ``routes.auth.verify_google_id_token`` is patched so no real Google network
  call is made.
- ``settings.GOOGLE_CLIENT_ID`` is set via monkeypatch so the endpoint thinks
  Google login is configured.
- The rate-limiter counters are reset before/after every test (same pattern
  used by test_posts.py).
"""

import os
import sys

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from unittest.mock import patch

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import ip_limiter  # noqa: E402
from models.user import User  # noqa: E402

URL = "/api/auth/google"

# A fake Google payload returned by the mock
_FAKE_SUB   = "google-sub-test-001"
_FAKE_EMAIL = "testgoogle@example.com"
_FAKE_NAME  = "Google Tester"
_FAKE_PHONE = "9800000099"   # not used by any conftest user

_GOOD_PAYLOAD = {
    "sub":            _FAKE_SUB,
    "email":          _FAKE_EMAIL,
    "email_verified": True,
    "name":           _FAKE_NAME,
}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _mock_verify(payload=None, raise_exc=None):
    """Return a context manager that patches verify_google_id_token."""
    if raise_exc is not None:
        def _side_effect(credential):
            raise raise_exc
        return patch("routes.auth.verify_google_id_token", side_effect=_side_effect)
    _p = dict(_GOOD_PAYLOAD) if payload is None else payload
    return patch("routes.auth.verify_google_id_token", return_value=_p)


def _set_client_id(monkeypatch, value="fake-client-id.apps.googleusercontent.com"):
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", value)


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _reset_limiters():
    ip_limiter.reset()
    yield
    ip_limiter.reset()


# ── Tests ─────────────────────────────────────────────────────────────────────

class TestGoogleLogin:

    # 1. New user without phone → needs_phone, no user created
    def test_new_user_no_phone_returns_needs_phone(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        with _mock_verify():
            r = client.post(URL, json={"credential": "tok"})
        assert r.status_code == 200
        body = r.json()
        assert body["needs_phone"] is True
        assert body["name"] == _FAKE_NAME
        assert body["email"] == _FAKE_EMAIL
        # No user should have been created for this google_sub
        db = SessionLocal()
        try:
            assert db.query(User).filter(User.google_sub == _FAKE_SUB).first() is None
        finally:
            db.close()

    # 2. New user with phone → created; token works on /auth/me;
    #    email_verified true; has_password false; google_linked true
    def test_new_user_with_phone_creates_account(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        sub   = "google-sub-new-phone-001"
        phone = "9800000091"
        payload = {**_GOOD_PAYLOAD, "sub": sub, "email": "newphone@example.com"}
        with _mock_verify(payload=payload):
            r = client.post(URL, json={"credential": "tok", "phone": phone})
        assert r.status_code == 200
        body = r.json()
        assert body["needs_phone"] is False
        assert "access_token" in body
        user_out = body["user"]
        assert user_out["has_password"] is False
        assert user_out["google_linked"] is True
        assert user_out["phone"] == phone

        # Token works on /auth/me
        token = body["access_token"]
        me = client.get("/api/auth/me", headers=auth(token))
        assert me.status_code == 200
        assert me.json()["id"] == user_out["id"]

        # DB confirms email_verified
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.google_sub == sub).first()
            assert u is not None
            assert u.email_verified is True
            assert u.hashed_password == ""
        finally:
            db.close()

    # 3. Returning user with same google_sub logs in
    def test_returning_google_sub_logs_in(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        sub   = "google-sub-returning-001"
        phone = "9800000092"
        payload = {**_GOOD_PAYLOAD, "sub": sub, "email": "returning@example.com"}

        # First call: create
        with _mock_verify(payload=payload):
            r1 = client.post(URL, json={"credential": "tok", "phone": phone})
        assert r1.status_code == 200
        first_user_id = r1.json()["user"]["id"]

        # Second call: same sub, no phone
        with _mock_verify(payload=payload):
            r2 = client.post(URL, json={"credential": "tok"})
        assert r2.status_code == 200
        body2 = r2.json()
        assert body2["needs_phone"] is False
        assert body2["user"]["id"] == first_user_id

    # 4. Phone already registered → 409; old user still has no google_sub
    def test_phone_already_registered_returns_409(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        # Use a seeded user's phone
        existing_phone = SEED["users"]["other"]["phone"]
        sub = "google-sub-conflict-001"
        payload = {**_GOOD_PAYLOAD, "sub": sub, "email": "conflict@example.com"}

        with _mock_verify(payload=payload):
            r = client.post(URL, json={"credential": "tok", "phone": existing_phone})
        assert r.status_code == 409
        assert "already registered" in r.json()["detail"]

        # The seeded user must still have no google_sub
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.phone == existing_phone).first()
            assert u is not None
            assert u.google_sub is None
        finally:
            db.close()

    # 5. Invalid token → 401
    def test_invalid_token_returns_401(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        with _mock_verify(raise_exc=ValueError("bad token")):
            r = client.post(URL, json={"credential": "bad"})
        assert r.status_code == 401
        assert "Google sign-in failed" in r.json()["detail"]

    # 6. email_verified false → 401
    def test_unverified_email_returns_401(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        payload = {**_GOOD_PAYLOAD, "email_verified": False}
        with _mock_verify(payload=payload):
            r = client.post(URL, json={"credential": "tok"})
        assert r.status_code == 401
        assert "Google sign-in failed" in r.json()["detail"]

    # 7. GOOGLE_CLIENT_ID empty → 503
    def test_google_client_id_empty_returns_503(self, client, monkeypatch):
        _set_client_id(monkeypatch, value="")
        with _mock_verify():
            r = client.post(URL, json={"credential": "tok"})
        assert r.status_code == 503
        assert "not set up" in r.json()["detail"]

    # 8. Bad phone format → 422
    def test_bad_phone_format_returns_422(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        with _mock_verify():
            r = client.post(URL, json={"credential": "tok", "phone": "12345"})
        assert r.status_code == 422

    # 9. Google-only user calling /auth/login → 401, not 500
    def test_google_only_user_login_returns_401_not_500(self, client, monkeypatch):
        _set_client_id(monkeypatch)
        sub   = "google-sub-login-test-001"
        phone = "9800000093"
        payload = {**_GOOD_PAYLOAD, "sub": sub, "email": "logintest@example.com"}

        # Create the google-only account
        with _mock_verify(payload=payload):
            r = client.post(URL, json={"credential": "tok", "phone": phone})
        assert r.status_code == 200

        # Now try to log in with password
        r2 = client.post("/api/auth/login", json={"phone": phone, "password": "anypassword"})
        assert r2.status_code == 401
        assert "Invalid phone number or password" in r2.json()["detail"]
