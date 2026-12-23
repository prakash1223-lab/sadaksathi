"""
Tests for phone-OTP verification at signup, covering both switch positions.

Switch is set/cleared with monkeypatch so it never leaks into other tests.
IP limiter and OTP rows are reset before and after every test.

Covered scenarios
-----------------
  switch ON  — register: missing token, wrong phone, reset token used for
               signup, expired token, correct token → phone_verified=True.
  switch ON  — google new user: same token rules apply.
  switch OFF — register: otp_token ignored, phone_verified=False.
  switch OFF — google new user: otp_token ignored.
  switch OFF — /otp/send purpose=signup → 400, no row, no SMS.
  switch ON  — /otp/send purpose=signup works normally.
  reset-password sets phone_verified=True (independent of switch).
  old unverified account can still log in.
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
from core.security import create_access_token, hash_password  # noqa: E402
from models.otp import PhoneOtp  # noqa: E402
from models.user import User  # noqa: E402
import routes.otp as otp_module  # noqa: E402

REGISTER_URL = "/api/auth/register"
GOOGLE_URL   = "/api/auth/google"
LOGIN_URL    = "/api/auth/login"
SEND_URL     = "/api/auth/otp/send"
CHECK_URL    = "/api/auth/otp/check"
RESET_URL    = "/api/auth/reset-password"
CONFIG_URL   = "/api/auth/config"

# Phones reserved for this module — none overlap with conftest seeds.
_REG_PHONE   = "9833000001"
_REG_PHONE2  = "9833000002"
_GOOG_PHONE  = "9833000011"
_GOOG_PHONE2 = "9833000012"
_RST_PHONE   = "9833000021"
_OLD_PHONE   = "9833000031"

_FAKE_SUB    = "google-otp-test-sub-001"
_FAKE_EMAIL  = "otptest@example.com"
_FAKE_NAME   = "OTP Tester"

_GOOD_GOOGLE_PAYLOAD = {
    "sub": _FAKE_SUB,
    "email": _FAKE_EMAIL,
    "email_verified": True,
    "name": _FAKE_NAME,
}


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def _reset_state():
    ip_limiter.reset()
    _clear_otps()
    _delete_users([
        _REG_PHONE, _REG_PHONE2, _GOOG_PHONE, _GOOG_PHONE2,
        _RST_PHONE, _OLD_PHONE,
    ])
    yield
    ip_limiter.reset()
    _clear_otps()
    _delete_users([
        _REG_PHONE, _REG_PHONE2, _GOOG_PHONE, _GOOG_PHONE2,
        _RST_PHONE, _OLD_PHONE,
    ])


@pytest.fixture
def switch_on(monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "REQUIRE_PHONE_OTP", True)


@pytest.fixture
def switch_off(monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "REQUIRE_PHONE_OTP", False)


# ── DB helpers ────────────────────────────────────────────────────────────────

def _clear_otps():
    db = SessionLocal()
    try:
        db.query(PhoneOtp).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _delete_users(phones):
    db = SessionLocal()
    try:
        db.query(User).filter(User.phone.in_(phones)).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _get_user(phone: str):
    db = SessionLocal()
    try:
        return db.query(User).filter(User.phone == phone).first()
    finally:
        db.close()


def _create_user(phone: str, password: str = "Secret123") -> User:
    db = SessionLocal()
    try:
        u = User(
            name="Test User",
            phone=phone,
            hashed_password=hash_password(password),
            email=None,
            phone_verified=False,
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
            if otp_module._hash_code(phone, purpose, candidate) == row.code_hash:
                return candidate
    finally:
        db.close()
    return None  # pragma: no cover


def _get_valid_signup_token(client, phone: str) -> str:
    """Send a signup OTP and return the validated otp_token."""
    with patch("routes.otp.send_sms"):
        r = client.post(SEND_URL, json={"phone": phone, "purpose": "signup"})
    assert r.status_code == 200, r.text
    code = _real_code(phone, "signup")
    r2 = client.post(CHECK_URL, json={"phone": phone, "purpose": "signup", "code": code})
    assert r2.status_code == 200, r2.text
    return r2.json()["otp_token"]


def _get_valid_reset_token(client, phone: str) -> str:
    """Send a reset OTP and return the validated otp_token."""
    with patch("routes.otp.send_sms"):
        r = client.post(SEND_URL, json={"phone": phone, "purpose": "reset"})
    assert r.status_code == 200, r.text
    code = _real_code(phone, "reset")
    r2 = client.post(CHECK_URL, json={"phone": phone, "purpose": "reset", "code": code})
    assert r2.status_code == 200, r2.text
    return r2.json()["otp_token"]


def _mock_google(sub=None, phone_override=None):
    payload = dict(_GOOD_GOOGLE_PAYLOAD)
    if sub is not None:
        payload["sub"] = sub
    return patch("routes.auth.verify_google_id_token", return_value=payload)


# ═══════════════════════════════════════════════════════════════════════════════
# GET /auth/config
# ═══════════════════════════════════════════════════════════════════════════════

def test_config_switch_off(client, switch_off):
    r = client.get(CONFIG_URL)
    assert r.status_code == 200
    assert r.json() == {"require_phone_otp": False}


def test_config_switch_on(client, switch_on):
    r = client.get(CONFIG_URL)
    assert r.status_code == 200
    assert r.json() == {"require_phone_otp": True}


# ═══════════════════════════════════════════════════════════════════════════════
# switch OFF — register ignores otp_token, phone_verified=False
# ═══════════════════════════════════════════════════════════════════════════════

def test_register_switch_off_no_token(client, switch_off):
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
    })
    assert r.status_code == 201, r.text
    u = _get_user(_REG_PHONE)
    assert u is not None
    assert u.phone_verified is False


def test_register_switch_off_token_ignored(client, switch_off):
    """With switch off, supplying a token is harmless — register still succeeds."""
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
        "otp_token": "some-random-garbage",
    })
    assert r.status_code == 201, r.text
    u = _get_user(_REG_PHONE)
    assert u.phone_verified is False


# ═══════════════════════════════════════════════════════════════════════════════
# switch ON — register: missing token
# ═══════════════════════════════════════════════════════════════════════════════

def test_register_switch_on_missing_token(client, switch_on):
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
    })
    assert r.status_code == 400
    assert "Phone verification required" in r.json()["detail"]
    # No user created
    assert _get_user(_REG_PHONE) is None


# ═══════════════════════════════════════════════════════════════════════════════
# switch ON — register: wrong phone in token
# ═══════════════════════════════════════════════════════════════════════════════

def test_register_switch_on_wrong_phone(client, switch_on):
    # Issue a token for a different phone
    token = create_access_token(
        {"phone": _REG_PHONE2, "purpose": "signup", "typ": "otp"},
        expires_delta=timedelta(minutes=10),
    )
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
        "otp_token": token,
    })
    assert r.status_code == 400
    assert "Phone verification required" in r.json()["detail"]
    assert _get_user(_REG_PHONE) is None


# ═══════════════════════════════════════════════════════════════════════════════
# switch ON — register: reset token used for signup (wrong purpose)
# ═══════════════════════════════════════════════════════════════════════════════

def test_register_switch_on_reset_token_rejected(client, switch_on):
    _create_user(_RST_PHONE)
    reset_token = create_access_token(
        {"phone": _REG_PHONE, "purpose": "reset", "typ": "otp", "pwh": "x" * 64},
        expires_delta=timedelta(minutes=10),
    )
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
        "otp_token": reset_token,
    })
    assert r.status_code == 400
    assert "Phone verification required" in r.json()["detail"]
    assert _get_user(_REG_PHONE) is None


# ═══════════════════════════════════════════════════════════════════════════════
# switch ON — register: expired token
# ═══════════════════════════════════════════════════════════════════════════════

def test_register_switch_on_expired_token(client, switch_on):
    expired_token = create_access_token(
        {"phone": _REG_PHONE, "purpose": "signup", "typ": "otp"},
        expires_delta=timedelta(seconds=-1),
    )
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
        "otp_token": expired_token,
    })
    assert r.status_code == 400
    assert "Phone verification required" in r.json()["detail"]
    assert _get_user(_REG_PHONE) is None


# ═══════════════════════════════════════════════════════════════════════════════
# switch ON — register: valid token → phone_verified=True
# ═══════════════════════════════════════════════════════════════════════════════

def test_register_switch_on_valid_token(client, switch_on):
    otp_token = _get_valid_signup_token(client, _REG_PHONE)
    r = client.post(REGISTER_URL, json={
        "name": "Test User",
        "phone": _REG_PHONE,
        "password": "Secret123",
        "otp_token": otp_token,
    })
    assert r.status_code == 201, r.text
    u = _get_user(_REG_PHONE)
    assert u is not None
    assert u.phone_verified is True


# ═══════════════════════════════════════════════════════════════════════════════
# switch ON — /otp/send purpose=signup works (and returns 200)
# ═══════════════════════════════════════════════════════════════════════════════

def test_otp_send_signup_switch_on(client, switch_on):
    with patch("routes.otp.send_sms") as mock_sms:
        r = client.post(SEND_URL, json={"phone": _REG_PHONE, "purpose": "signup"})
    assert r.status_code == 200, r.text
    mock_sms.assert_called_once()
    # Row was created
    db = SessionLocal()
    try:
        row = (
            db.query(PhoneOtp)
            .filter(PhoneOtp.phone == _REG_PHONE, PhoneOtp.purpose == "signup")
            .first()
        )
        assert row is not None
    finally:
        db.close()


# ═══════════════════════════════════════════════════════════════════════════════
# switch OFF — /otp/send purpose=signup → 400, no row, no SMS
# ═══════════════════════════════════════════════════════════════════════════════

def test_otp_send_signup_switch_off(client, switch_off):
    with patch("routes.otp.send_sms") as mock_sms:
        r = client.post(SEND_URL, json={"phone": _REG_PHONE, "purpose": "signup"})
    assert r.status_code == 400
    assert "not available" in r.json()["detail"]
    mock_sms.assert_not_called()
    # No row created
    db = SessionLocal()
    try:
        row = (
            db.query(PhoneOtp)
            .filter(PhoneOtp.phone == _REG_PHONE, PhoneOtp.purpose == "signup")
            .first()
        )
        assert row is None
    finally:
        db.close()


# ═══════════════════════════════════════════════════════════════════════════════
# switch OFF — /otp/send purpose=reset still works
# ═══════════════════════════════════════════════════════════════════════════════

def test_otp_send_reset_unaffected_by_switch_off(client, switch_off):
    _create_user(_RST_PHONE)
    with patch("routes.otp.send_sms") as mock_sms:
        r = client.post(SEND_URL, json={"phone": _RST_PHONE, "purpose": "reset"})
    assert r.status_code == 200, r.text
    mock_sms.assert_called_once()


# ═══════════════════════════════════════════════════════════════════════════════
# Google new user — switch OFF: no token needed, phone_verified=False
# ═══════════════════════════════════════════════════════════════════════════════

def test_google_new_user_switch_off(client, switch_off, monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-off-001"
    with _mock_google(sub=sub):
        r = client.post(GOOGLE_URL, json={"credential": "tok", "phone": _GOOG_PHONE})
    assert r.status_code == 200, r.text
    u = _get_user(_GOOG_PHONE)
    assert u is not None
    assert u.phone_verified is False


def test_google_new_user_switch_off_token_ignored(client, switch_off, monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-off-002"
    with _mock_google(sub=sub):
        r = client.post(GOOGLE_URL, json={
            "credential": "tok",
            "phone": _GOOG_PHONE,
            "otp_token": "garbage",
        })
    assert r.status_code == 200, r.text
    u = _get_user(_GOOG_PHONE)
    assert u.phone_verified is False


# ═══════════════════════════════════════════════════════════════════════════════
# Google new user — switch ON: missing token
# ═══════════════════════════════════════════════════════════════════════════════

def test_google_new_user_switch_on_missing_token(client, switch_on, monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-on-001"
    with _mock_google(sub=sub):
        r = client.post(GOOGLE_URL, json={"credential": "tok", "phone": _GOOG_PHONE})
    assert r.status_code == 400
    assert "Phone verification required" in r.json()["detail"]
    assert _get_user(_GOOG_PHONE) is None


# ═══════════════════════════════════════════════════════════════════════════════
# Google new user — switch ON: wrong phone in token
# ═══════════════════════════════════════════════════════════════════════════════

def test_google_new_user_switch_on_wrong_phone(client, switch_on, monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-on-002"
    token = create_access_token(
        {"phone": _GOOG_PHONE2, "purpose": "signup", "typ": "otp"},
        expires_delta=timedelta(minutes=10),
    )
    with _mock_google(sub=sub):
        r = client.post(GOOGLE_URL, json={
            "credential": "tok",
            "phone": _GOOG_PHONE,
            "otp_token": token,
        })
    assert r.status_code == 400
    assert "Phone verification required" in r.json()["detail"]
    assert _get_user(_GOOG_PHONE) is None


# ═══════════════════════════════════════════════════════════════════════════════
# Google new user — switch ON: valid token → phone_verified=True
# ═══════════════════════════════════════════════════════════════════════════════

def test_google_new_user_switch_on_valid_token(client, switch_on, monkeypatch):
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-on-003"
    otp_token = _get_valid_signup_token(client, _GOOG_PHONE)
    with _mock_google(sub=sub):
        r = client.post(GOOGLE_URL, json={
            "credential": "tok",
            "phone": _GOOG_PHONE,
            "otp_token": otp_token,
        })
    assert r.status_code == 200, r.text
    u = _get_user(_GOOG_PHONE)
    assert u is not None
    assert u.phone_verified is True


# ═══════════════════════════════════════════════════════════════════════════════
# Google returning user — switch ON does NOT apply (needs_phone / 409 unchanged)
# ═══════════════════════════════════════════════════════════════════════════════

def test_google_returning_user_unaffected_by_switch(client, switch_on, monkeypatch):
    """Returning Google user logs in normally even when switch is on."""
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-returning-001"
    otp_token = _get_valid_signup_token(client, _GOOG_PHONE)
    # Create the user first
    with _mock_google(sub=sub):
        r1 = client.post(GOOGLE_URL, json={
            "credential": "tok",
            "phone": _GOOG_PHONE,
            "otp_token": otp_token,
        })
    assert r1.status_code == 200, r1.text

    # Second call: existing user, no phone, no token — should still log in
    with _mock_google(sub=sub):
        r2 = client.post(GOOGLE_URL, json={"credential": "tok"})
    assert r2.status_code == 200
    assert r2.json()["needs_phone"] is False


def test_google_needs_phone_unaffected_by_switch(client, switch_on, monkeypatch):
    """needs_phone response (no phone provided, new sub) is unchanged."""
    from core.config import settings
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "fake-client-id")
    sub = "google-otp-needs-phone-001"
    with _mock_google(sub=sub):
        r = client.post(GOOGLE_URL, json={"credential": "tok"})
    assert r.status_code == 200
    assert r.json()["needs_phone"] is True


# ═══════════════════════════════════════════════════════════════════════════════
# reset-password sets phone_verified=True (switch state does not matter)
# ═══════════════════════════════════════════════════════════════════════════════

def test_reset_password_sets_phone_verified(client, switch_off):
    """reset-password always sets phone_verified=True regardless of switch."""
    _create_user(_RST_PHONE, password="OldPass1")
    u_before = _get_user(_RST_PHONE)
    assert u_before.phone_verified is False

    reset_token = _get_valid_reset_token(client, _RST_PHONE)
    r = client.post(RESET_URL, json={"otp_token": reset_token, "new_password": "NewPass1"})
    assert r.status_code == 200, r.text

    u_after = _get_user(_RST_PHONE)
    assert u_after.phone_verified is True


def test_reset_password_sets_phone_verified_switch_on(client, switch_on):
    """reset-password sets phone_verified=True even when switch is on."""
    _create_user(_RST_PHONE, password="OldPass1")

    reset_token = _get_valid_reset_token(client, _RST_PHONE)
    r = client.post(RESET_URL, json={"otp_token": reset_token, "new_password": "NewPass1"})
    assert r.status_code == 200, r.text

    u_after = _get_user(_RST_PHONE)
    assert u_after.phone_verified is True


# ═══════════════════════════════════════════════════════════════════════════════
# Old unverified account can still log in (login does not check phone_verified)
# ═══════════════════════════════════════════════════════════════════════════════

def test_old_unverified_account_can_log_in(client, switch_on):
    """Pre-existing accounts with phone_verified=False can still log in."""
    _create_user(_OLD_PHONE, password="OldPass1")
    r = client.post(LOGIN_URL, json={"phone": _OLD_PHONE, "password": "OldPass1"})
    assert r.status_code == 200, r.text
    assert "access_token" in r.json()
