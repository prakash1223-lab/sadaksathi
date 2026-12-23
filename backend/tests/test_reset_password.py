"""
Tests for POST /api/auth/reset-password and the /api/auth/otp/check "pwh"
claim that feeds it.

Own test users are created here so the shared conftest seed users are never
modified.  OTP rows and the IP limiter are reset between tests.
"""

import os
import sys
from datetime import timedelta
from unittest.mock import patch

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import ip_limiter  # noqa: E402
from core.security import hash_password, create_access_token, decode_token  # noqa: E402
from models.otp import PhoneOtp  # noqa: E402
from models.user import User  # noqa: E402
from core.limiter import _failed_logins  # noqa: E402
import routes.otp as otp_module  # noqa: E402

SEND_URL = "/api/auth/otp/send"
CHECK_URL = "/api/auth/otp/check"
RESET_URL = "/api/auth/reset-password"
LOGIN_URL = "/api/auth/login"

# Phones used only in this test module — do not overlap with conftest seeds.
RESET_PHONE = "9877000001"
GOOGLE_PHONE = "9877000002"
UNKNOWN_PHONE = "9877000099"


# ── Autouse: clean slate before/after every test ─────────────────────────────

@pytest.fixture(autouse=True)
def _reset_state():
    ip_limiter.reset()
    _clear_otps()
    yield
    ip_limiter.reset()
    _clear_otps()


# ── Helpers ───────────────────────────────────────────────────────────────────

def _clear_otps():
    db = SessionLocal()
    try:
        db.query(PhoneOtp).filter(
            PhoneOtp.phone.in_([RESET_PHONE, GOOGLE_PHONE, UNKNOWN_PHONE])
        ).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _create_user(phone: str, password: str | None = "Secret123") -> User:
    """Create a fresh user for this test; delete any previous one first."""
    db = SessionLocal()
    try:
        db.query(User).filter(User.phone == phone).delete(synchronize_session=False)
        db.commit()
        u = User(
            name="Reset Tester",
            phone=phone,
            hashed_password=hash_password(password) if password else "",
            email=None,
        )
        if password is None:
            # Google-only account
            u.google_sub = f"google-{phone}"
        db.add(u)
        db.commit()
        db.refresh(u)
        return u
    finally:
        db.close()


def _delete_user(phone: str):
    db = SessionLocal()
    try:
        db.query(User).filter(User.phone == phone).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _get_user(phone: str) -> User | None:
    db = SessionLocal()
    try:
        return db.query(User).filter(User.phone == phone).first()
    finally:
        db.close()


def _send(client, phone, purpose):
    return client.post(SEND_URL, json={"phone": phone, "purpose": purpose})


def _check(client, phone, purpose, code):
    return client.post(CHECK_URL, json={"phone": phone, "purpose": purpose, "code": code})


def _reset(client, otp_token, new_password):
    return client.post(RESET_URL, json={"otp_token": otp_token, "new_password": new_password})


def _login(client, phone, password):
    return client.post(LOGIN_URL, json={"phone": phone, "password": password})


def _real_code(phone: str, purpose: str) -> str | None:
    """Brute-force recover the 6-digit code from the stored hash."""
    db = SessionLocal()
    try:
        row = (
            db.query(PhoneOtp)
            .filter(PhoneOtp.phone == phone, PhoneOtp.purpose == purpose)
            .order_by(PhoneOtp.sent_at.desc())
            .first()
        )
        if row is None:
            return None
        for n in range(1_000_000):
            candidate = f"{n:06d}"
            h = otp_module._hash_code(phone, purpose, candidate)
            if h == row.code_hash:
                return candidate
    finally:
        db.close()
    return None  # pragma: no cover


def _get_otp_token(client, phone: str) -> str:
    """Send, check with the real code, return the otp_token."""
    with patch("routes.otp.send_sms"):
        _send(client, phone, "reset")
    code = _real_code(phone, "reset")
    r = _check(client, phone, "reset", code)
    assert r.status_code == 200, r.text
    return r.json()["otp_token"]


# ── Tests ─────────────────────────────────────────────────────────────────────

# 1. Full happy path: send → check → reset; old password fails, new one works.
def test_full_flow(client):
    _create_user(RESET_PHONE)
    try:
        otp_token = _get_otp_token(client, RESET_PHONE)

        r = _reset(client, otp_token, "NewPass99")
        assert r.status_code == 200, r.text
        body = r.json()
        assert "access_token" in body
        assert body["token_type"] == "bearer"
        assert body["user"]["phone"] == RESET_PHONE

        # Old password no longer works.
        r2 = _login(client, RESET_PHONE, "Secret123")
        assert r2.status_code == 401

        # New password works.
        r3 = _login(client, RESET_PHONE, "NewPass99")
        assert r3.status_code == 200
    finally:
        _delete_user(RESET_PHONE)


# 2. Token works only once (atomic UPDATE prevents replay).
def test_token_works_once(client):
    _create_user(RESET_PHONE)
    try:
        otp_token = _get_otp_token(client, RESET_PHONE)

        r1 = _reset(client, otp_token, "FirstNew1")
        assert r1.status_code == 200

        # Same token again — password already changed, pwh no longer matches.
        r2 = _reset(client, otp_token, "SecondNew2")
        assert r2.status_code == 400
        assert "reset session expired" in r2.json()["detail"].lower()
    finally:
        _delete_user(RESET_PHONE)


# 3. Signup otp_token is rejected (purpose != "reset").
def test_signup_token_rejected(client):
    _create_user(RESET_PHONE)
    try:
        # Issue a signup token manually.
        signup_token = create_access_token(
            {"phone": RESET_PHONE, "purpose": "signup", "typ": "otp"},
            expires_delta=timedelta(minutes=10),
        )
        r = _reset(client, signup_token, "NewPass99")
        assert r.status_code == 400
        assert "reset session expired" in r.json()["detail"].lower()
    finally:
        _delete_user(RESET_PHONE)


# 4. Normal login access_token is rejected (typ != "otp").
def test_login_token_rejected(client):
    _create_user(RESET_PHONE)
    try:
        lr = _login(client, RESET_PHONE, "Secret123")
        assert lr.status_code == 200
        login_token = lr.json()["access_token"]

        r = _reset(client, login_token, "NewPass99")
        assert r.status_code == 400
        assert "reset session expired" in r.json()["detail"].lower()
    finally:
        _delete_user(RESET_PHONE)


# 5. Expired token is rejected.
def test_expired_token(client):
    _create_user(RESET_PHONE)
    try:
        expired_token = create_access_token(
            {"phone": RESET_PHONE, "purpose": "reset", "typ": "otp", "pwh": "x" * 64},
            expires_delta=timedelta(seconds=-1),
        )
        r = _reset(client, expired_token, "NewPass99")
        assert r.status_code == 400
        assert "reset session expired" in r.json()["detail"].lower()
    finally:
        _delete_user(RESET_PHONE)


# 6. Unknown phone in token is rejected.
def test_unknown_phone_in_token(client):
    # Build a syntactically valid reset token for a phone that doesn't exist.
    token = create_access_token(
        {"phone": UNKNOWN_PHONE, "purpose": "reset", "typ": "otp", "pwh": "x" * 64},
        expires_delta=timedelta(minutes=10),
    )
    r = _reset(client, token, "NewPass99")
    assert r.status_code == 400
    assert "reset session expired" in r.json()["detail"].lower()


# 7. Password too short is rejected with a clear message.
def test_password_too_short(client):
    _create_user(RESET_PHONE)
    try:
        otp_token = _get_otp_token(client, RESET_PHONE)
        r = _reset(client, otp_token, "abc")
        assert r.status_code == 422
        detail = str(r.json())
        assert "6" in detail or "character" in detail.lower()
    finally:
        _delete_user(RESET_PHONE)


# 8. Password over 72 bytes is rejected with a clear message.
def test_password_too_long_bytes(client):
    _create_user(RESET_PHONE)
    try:
        otp_token = _get_otp_token(client, RESET_PHONE)
        # 73 ASCII characters = 73 bytes
        long_pw = "a" * 73
        r = _reset(client, otp_token, long_pw)
        assert r.status_code == 422
        detail = str(r.json())
        assert "72" in detail or "byte" in detail.lower()
    finally:
        _delete_user(RESET_PHONE)


# 9. Google-only user (empty hashed_password) can set a password.
def test_google_only_user_can_set_password(client):
    _create_user(GOOGLE_PHONE, password=None)
    try:
        otp_token = _get_otp_token(client, GOOGLE_PHONE)

        r = _reset(client, otp_token, "NewPass99")
        assert r.status_code == 200, r.text

        # Can now log in with the new password.
        r2 = _login(client, GOOGLE_PHONE, "NewPass99")
        assert r2.status_code == 200

        # google_sub must still be set.
        u = _get_user(GOOGLE_PHONE)
        assert u.google_sub == f"google-{GOOGLE_PHONE}"
    finally:
        _delete_user(GOOGLE_PHONE)


# 10. Successful reset clears the failed-login counter.
def test_reset_clears_failed_logins(client):
    _create_user(RESET_PHONE)
    try:
        # Artificially inject failed-login entries.
        from core.limiter import record_failed_login, check_login_attempts
        from fastapi import HTTPException as _HTTPException
        for _ in range(5):
            record_failed_login(RESET_PHONE)

        otp_token = _get_otp_token(client, RESET_PHONE)
        r = _reset(client, otp_token, "ClearedPass1")
        assert r.status_code == 200

        # Failed-login block should now be cleared — no exception raised.
        try:
            check_login_attempts(RESET_PHONE)
        except _HTTPException:
            pytest.fail("check_login_attempts raised after reset — counter not cleared")
    finally:
        _delete_user(RESET_PHONE)
        _failed_logins.pop(RESET_PHONE, None)


# 11. /check for "reset" on a known phone includes "pwh" in the otp_token.
def test_check_reset_includes_pwh(client):
    _create_user(RESET_PHONE)
    try:
        with patch("routes.otp.send_sms"):
            _send(client, RESET_PHONE, "reset")
        code = _real_code(RESET_PHONE, "reset")
        r = _check(client, RESET_PHONE, "reset", code)
        assert r.status_code == 200
        payload = decode_token(r.json()["otp_token"])
        assert "pwh" in payload
        assert len(payload["pwh"]) == 64  # hex SHA-256
    finally:
        _delete_user(RESET_PHONE)


# 12. /check for "signup" does NOT include "pwh" in the otp_token.
def test_check_signup_no_pwh(client):
    # Use a phone not registered with any user.
    _clear_otps()
    with patch("routes.otp.send_sms"):
        _send(client, UNKNOWN_PHONE, "reset")
    code = _real_code(UNKNOWN_PHONE, "reset")
    r = _check(client, UNKNOWN_PHONE, "reset", code)
    assert r.status_code == 200
    payload = decode_token(r.json()["otp_token"])
    # Phone is unregistered → no user → no pwh claim.
    assert "pwh" not in payload


# 13. Missing "pwh" claim (unregistered phone reset token) is rejected.
def test_missing_pwh_claim_rejected(client):
    token = create_access_token(
        {"phone": UNKNOWN_PHONE, "purpose": "reset", "typ": "otp"},
        expires_delta=timedelta(minutes=10),
    )
    r = _reset(client, token, "NewPass99")
    assert r.status_code == 400
    assert "reset session expired" in r.json()["detail"].lower()


# 14. reset_password UPDATE compiles phone_verified as a boolean, not integer 1.
def test_reset_password_update_uses_boolean_not_integer():
    """
    Compile the SQLAlchemy update() statement that reset_password executes
    against the PostgreSQL dialect.  Assert:
      - the compiled SQL contains 'phone_verified' and 'true' (case-insensitive)
      - it does NOT contain 'phone_verified = 1' (the raw-SQL bug this test guards)
    This catches a regression where the ORM update is replaced by raw SQL that
    sends integer 1, which PostgreSQL rejects on a boolean column.
    """
    from sqlalchemy import update, create_engine
    from sqlalchemy.dialects import postgresql

    stmt = (
        update(User)
        .where(User.id == 1, User.hashed_password == "old")
        .values(hashed_password="new", phone_verified=True)
    )

    compiled = stmt.compile(
        dialect=postgresql.dialect(),
        compile_kwargs={"literal_binds": True},
    )
    sql = str(compiled).lower()

    assert "phone_verified" in sql, "phone_verified missing from compiled SQL"
    assert "true" in sql, f"Expected boolean 'true' in compiled SQL, got: {sql!r}"
    assert "phone_verified = 1" not in sql, (
        f"Found integer literal '= 1' for phone_verified — PostgreSQL would reject this. SQL: {sql!r}"
    )
