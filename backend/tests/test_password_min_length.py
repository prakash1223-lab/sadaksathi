"""
Tests for the 8-character minimum password rule.

Covers:
  - register with 7-character password → 422
  - register with 8-character password → 201
  - reset-password with 7-character new_password → 422
  - change-password with 7-character new_password → 400
  - a user whose stored password hash was created with a 6-character password
    can still log in (no length gate on login)
"""

import os
import sys
from unittest.mock import patch

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from core.database import SessionLocal
from core.limiter import ip_limiter
from core.security import hash_password, create_access_token
from models.otp import PhoneOtp
from models.user import User
import routes.otp as otp_module

REGISTER_URL   = "/api/auth/register"
LOGIN_URL      = "/api/auth/login"
RESET_URL      = "/api/auth/reset-password"
CHANGE_URL     = "/api/users/change-password"
OTP_SEND_URL   = "/api/auth/otp/send"
OTP_CHECK_URL  = "/api/auth/otp/check"

# Phones used only in this module — do not overlap with conftest seeds.
REG_PHONE      = "9877100001"
RESET_PH       = "9877100002"
CHANGE_PH      = "9877100003"
OLD_PW_PH      = "9877100004"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _delete_phone(phone: str):
    db = SessionLocal()
    try:
        db.query(User).filter(User.phone == phone).delete(synchronize_session=False)
        db.query(PhoneOtp).filter(PhoneOtp.phone == phone).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _create_user(phone: str, password: str) -> User:
    db = SessionLocal()
    try:
        db.query(User).filter(User.phone == phone).delete(synchronize_session=False)
        db.commit()
        u = User(
            name="PwLen Tester",
            phone=phone,
            hashed_password=hash_password(password),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u
    finally:
        db.close()


def _real_code(phone: str, purpose: str) -> str | None:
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
    return None


def _get_otp_token(client, phone: str) -> str:
    with patch("routes.otp.send_sms"):
        client.post(OTP_SEND_URL, json={"phone": phone, "purpose": "reset"})
    code = _real_code(phone, "reset")
    r = client.post(OTP_CHECK_URL, json={"phone": phone, "purpose": "reset", "code": code})
    assert r.status_code == 200, r.text
    return r.json()["otp_token"]


def _auth_header(user_id: int) -> dict:
    return {"Authorization": f"Bearer {create_access_token({'sub': str(user_id)})}"}


# ── Autouse reset ─────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _clean():
    ip_limiter.reset()
    yield
    ip_limiter.reset()
    for ph in (REG_PHONE, RESET_PH, CHANGE_PH, OLD_PW_PH):
        _delete_phone(ph)


# ── register ──────────────────────────────────────────────────────────────────

def test_register_7char_password_rejected(client):
    """POST /auth/register with a 7-character password must return 422."""
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": REG_PHONE,
        "password": "1234567",   # exactly 7 characters
    })
    assert r.status_code == 422, r.text
    detail = str(r.json())
    assert "8" in detail or "character" in detail.lower()


def test_register_8char_password_accepted(client):
    """POST /auth/register with an 8-character password must return 201."""
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": REG_PHONE,
        "password": "12345678",  # exactly 8 characters
    })
    assert r.status_code == 201, r.text
    assert "access_token" in r.json()


# ── reset-password ────────────────────────────────────────────────────────────

def test_reset_password_7char_rejected(client):
    """POST /auth/reset-password with a 7-character new_password must return 422."""
    _create_user(RESET_PH, "OldPass99")
    otp_token = _get_otp_token(client, RESET_PH)
    r = client.post(RESET_URL, json={"otp_token": otp_token, "new_password": "1234567"})
    assert r.status_code == 422, r.text
    detail = str(r.json())
    assert "8" in detail or "character" in detail.lower()


# ── change-password ───────────────────────────────────────────────────────────

def test_change_password_7char_rejected(client):
    """PATCH /users/change-password with a 7-character new_password must return 400."""
    u = _create_user(CHANGE_PH, "OldPass99")
    r = client.patch(CHANGE_URL, json={
        "current_password": "OldPass99",
        "new_password":     "1234567",   # 7 characters
        "confirm_password": "1234567",
    }, headers=_auth_header(u.id))
    assert r.status_code == 400, r.text
    detail = r.json().get("detail", "")
    assert "8" in detail or "character" in detail.lower()


# ── old 6-character stored password can still log in ─────────────────────────

def test_user_with_6char_stored_password_can_login(client):
    """A user registered before the min-length bump (6-char password) must
    still be able to log in.  Login must NOT enforce the new minimum."""
    short_pw = "abc123"   # 6 characters — below the new minimum
    _create_user(OLD_PW_PH, short_pw)
    r = client.post(LOGIN_URL, json={"phone": OLD_PW_PH, "password": short_pw})
    assert r.status_code == 200, (
        f"Login with a 6-char stored password failed — old users are locked out. "
        f"Response: {r.text}"
    )
    assert "access_token" in r.json()
