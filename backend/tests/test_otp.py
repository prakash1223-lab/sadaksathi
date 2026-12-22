"""
Tests for POST /api/auth/otp/send and /api/auth/otp/check.

Mocking strategy
----------------
- ``core.sms.send_sms`` is patched to a no-op so no real Sparrow call is made.
- ``core.sms.settings.SPARROW_TOKEN`` is kept empty (the conftest already sets
  DATABASE_URL and that is enough; SPARROW_TOKEN defaults to "").
- ``core.sms._IS_CLOUD`` is patched to False for the cloud-without-token test.
- IP limiter counters are reset before and after each test via an autouse
  fixture so this module's requests don't spill into other test modules.
- The per-phone in-memory send-times dict (routes.otp._send_times) is cleared
  before each test for the same reason.
"""

import os
import sys
from datetime import datetime, timedelta, timezone
from unittest.mock import patch, MagicMock

import pytest

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

# conftest.py sets DATABASE_URL to test.db and imports the app.
from tests.conftest import auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.limiter import ip_limiter  # noqa: E402
from core.security import decode_token  # noqa: E402
import routes.otp as otp_module  # noqa: E402
from models.otp import PhoneOtp  # noqa: E402
from models.user import User  # noqa: E402
from core.security import hash_password  # noqa: E402

SEND_URL = "/api/auth/otp/send"
CHECK_URL = "/api/auth/otp/check"

# A phone number that is not seeded in conftest
FRESH_PHONE = "9800000001"
REGISTERED_PHONE = "9801110001"  # owner from conftest seed


# ── Autouse fixture: reset limiters and per-phone state ──────────────────────

@pytest.fixture(autouse=True)
def _reset_state():
    ip_limiter.reset()
    otp_module._send_times.clear()
    yield
    ip_limiter.reset()
    otp_module._send_times.clear()


# ── Helper to wipe OTP rows between tests ────────────────────────────────────

def _clear_otps(phone: str | None = None):
    db = SessionLocal()
    try:
        q = db.query(PhoneOtp)
        if phone:
            q = q.filter(PhoneOtp.phone == phone)
        q.delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _send(client, phone, purpose, **kwargs):
    return client.post(SEND_URL, json={"phone": phone, "purpose": purpose}, **kwargs)


def _check(client, phone, purpose, code, **kwargs):
    return client.post(
        CHECK_URL,
        json={"phone": phone, "purpose": purpose, "code": code},
        **kwargs,
    )


def _latest_otp(phone: str, purpose: str) -> PhoneOtp | None:
    db = SessionLocal()
    try:
        return (
            db.query(PhoneOtp)
            .filter(PhoneOtp.phone == phone, PhoneOtp.purpose == purpose)
            .order_by(PhoneOtp.sent_at.desc())
            .first()
        )
    finally:
        db.close()


def _real_code(phone: str, purpose: str) -> str | None:
    """Brute-force recover the 6-digit code from the stored hash."""
    row = _latest_otp(phone, purpose)
    if row is None:
        return None
    for n in range(1_000_000):
        candidate = f"{n:06d}"
        h = otp_module._hash_code(phone, purpose, candidate)
        if h == row.code_hash:
            return candidate
    return None  # pragma: no cover


# ═══════════════════════════════════════════════════════════════════════════════
# 1. Send + check success (signup)
# ═══════════════════════════════════════════════════════════════════════════════

def test_send_check_success_signup(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms") as mock_sms:
        r = _send(client, FRESH_PHONE, "signup")
    assert r.status_code == 200, r.text
    mock_sms.assert_called_once()

    code = _real_code(FRESH_PHONE, "signup")
    assert code is not None

    r2 = _check(client, FRESH_PHONE, "signup", code)
    assert r2.status_code == 200, r2.text
    body = r2.json()
    assert "otp_token" in body

    payload = decode_token(body["otp_token"])
    assert payload is not None
    assert payload["phone"] == FRESH_PHONE
    assert payload["purpose"] == "signup"
    assert payload["typ"] == "otp"
    assert "sub" not in payload


# ═══════════════════════════════════════════════════════════════════════════════
# 2. Wrong code
# ═══════════════════════════════════════════════════════════════════════════════

def test_wrong_code(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    r = _check(client, FRESH_PHONE, "signup", "000000")
    # Might be right by luck 1/1M of the time — practically impossible
    assert r.status_code == 400
    assert "Wrong or expired" in r.json()["detail"]


# ═══════════════════════════════════════════════════════════════════════════════
# 3. Five wrong attempts → locked out
# ═══════════════════════════════════════════════════════════════════════════════

def test_five_wrong_attempts_locks(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    code = _real_code(FRESH_PHONE, "signup")
    # Submit 5 wrong codes
    for _ in range(5):
        _check(client, FRESH_PHONE, "signup", "000000")

    # 6th attempt — even the right code should fail
    r = _check(client, FRESH_PHONE, "signup", code)
    assert r.status_code == 400
    assert "Wrong or expired" in r.json()["detail"]


# ═══════════════════════════════════════════════════════════════════════════════
# 4. Expiry
# ═══════════════════════════════════════════════════════════════════════════════

def test_expired_code(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    # Back-date expires_at
    db = SessionLocal()
    try:
        row = _latest_otp(FRESH_PHONE, "signup")
        assert row is not None
        db.query(PhoneOtp).filter(PhoneOtp.id == row.id).update(
            {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}
        )
        db.commit()
    finally:
        db.close()

    code = _real_code(FRESH_PHONE, "signup")
    r = _check(client, FRESH_PHONE, "signup", code)
    assert r.status_code == 400
    assert "Wrong or expired" in r.json()["detail"]


# ═══════════════════════════════════════════════════════════════════════════════
# 5. Code works exactly once
# ═══════════════════════════════════════════════════════════════════════════════

def test_code_works_once(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    code = _real_code(FRESH_PHONE, "signup")
    r1 = _check(client, FRESH_PHONE, "signup", code)
    assert r1.status_code == 200

    r2 = _check(client, FRESH_PHONE, "signup", code)
    assert r2.status_code == 400


# ═══════════════════════════════════════════════════════════════════════════════
# 6. Old code is invalid after a new one is issued
# ═══════════════════════════════════════════════════════════════════════════════

def test_old_code_invalid_after_new(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    old_code = _real_code(FRESH_PHONE, "signup")

    # Wait the 60-second gap by manipulating sent_at
    db = SessionLocal()
    try:
        row = _latest_otp(FRESH_PHONE, "signup")
        db.query(PhoneOtp).filter(PhoneOtp.id == row.id).update(
            {
                "sent_at": datetime.now(timezone.utc) - timedelta(seconds=65),
            }
        )
        db.commit()
    finally:
        db.close()

    # Also clear the in-memory send-times so the gap check passes
    otp_module._send_times.clear()

    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    # The old code should now fail (a newer row exists)
    r = _check(client, FRESH_PHONE, "signup", old_code)
    # The old code either won't match the new row's hash, or if by miracle it
    # does, it succeeds — but practically it must 400 (1/1M chance of collision).
    new_code = _real_code(FRESH_PHONE, "signup")
    assert old_code != new_code or r.status_code == 200  # degenerate case
    if old_code != new_code:
        assert r.status_code == 400


# ═══════════════════════════════════════════════════════════════════════════════
# 7. 60-second gap enforcement
# ═══════════════════════════════════════════════════════════════════════════════

def test_60s_gap_enforcement(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    # Immediate second send should be blocked
    with patch("routes.otp.send_sms"):
        r = _send(client, FRESH_PHONE, "signup")
    assert r.status_code == 429
    assert "wait" in r.json()["detail"].lower()


# ═══════════════════════════════════════════════════════════════════════════════
# 8. 3-per-hour cap
# ═══════════════════════════════════════════════════════════════════════════════

def test_3_per_hour_cap(client):
    _clear_otps(FRESH_PHONE)
    # Send 3 times, spacing each call by manipulating in-memory times so the
    # 60-second gap rule doesn't fire.
    for i in range(3):
        # Back-date the in-memory timestamps so the gap check is satisfied
        otp_module._send_times[FRESH_PHONE] = [
            datetime.now(timezone.utc) - timedelta(seconds=70 * (3 - i))
            for i in range(len(otp_module._send_times[FRESH_PHONE]))
        ]
        with patch("routes.otp.send_sms"):
            r = _send(client, FRESH_PHONE, "signup")
        assert r.status_code == 200, f"send {i+1} failed: {r.text}"
        # Push the just-recorded timestamp far back so next send passes gap check
        if otp_module._send_times[FRESH_PHONE]:
            otp_module._send_times[FRESH_PHONE][-1] = (
                datetime.now(timezone.utc) - timedelta(seconds=70)
            )

    # 4th send should be blocked (3/hour cap)
    with patch("routes.otp.send_sms"):
        r4 = _send(client, FRESH_PHONE, "signup")
    assert r4.status_code == 429
    assert "hour" in r4.json()["detail"].lower()


# ═══════════════════════════════════════════════════════════════════════════════
# 9. Signup with already-registered phone
# ═══════════════════════════════════════════════════════════════════════════════

def test_signup_registered_phone(client):
    with patch("routes.otp.send_sms") as mock_sms:
        r = _send(client, REGISTERED_PHONE, "signup")
    assert r.status_code == 400
    assert "already registered" in r.json()["detail"]
    mock_sms.assert_not_called()

    # No OTP row should be created
    row = _latest_otp(REGISTERED_PHONE, "signup")
    assert row is None


# ═══════════════════════════════════════════════════════════════════════════════
# 10. Reset with unknown phone — same response, no SMS
# ═══════════════════════════════════════════════════════════════════════════════

def test_reset_unknown_phone_same_response(client):
    _clear_otps(FRESH_PHONE)
    unregistered = "9800000099"
    _clear_otps(unregistered)

    # Reset for a registered phone
    with patch("routes.otp.send_sms") as mock_registered:
        r_registered = _send(client, REGISTERED_PHONE, "reset")

    # Reset for an unregistered phone — gap timer fires for REGISTERED_PHONE,
    # use a fresh number here
    with patch("routes.otp.send_sms") as mock_unregistered:
        r_unregistered = _send(client, unregistered, "reset")

    assert r_registered.status_code == r_unregistered.status_code
    assert r_registered.json() == r_unregistered.json()

    # SMS for registered: sent via BackgroundTask — the mock is called after
    # the response (TestClient runs background tasks before returning).
    mock_registered.assert_called_once()
    # SMS for unregistered: must NOT be sent
    mock_unregistered.assert_not_called()

    # Both phones should have a row (limits apply equally)
    assert _latest_otp(REGISTERED_PHONE, "reset") is not None
    assert _latest_otp(unregistered, "reset") is not None


# ═══════════════════════════════════════════════════════════════════════════════
# 11. Cloud without token → SmsError on send
# ═══════════════════════════════════════════════════════════════════════════════

def test_cloud_without_token_raises(client):
    """When on cloud and SPARROW_TOKEN is empty, send_sms must raise SmsError."""
    from core.sms import send_sms, SmsError
    import core.sms as sms_module

    with patch.object(sms_module, "_IS_CLOUD", True), \
         patch.object(sms_module.settings, "SPARROW_TOKEN", ""):
        with pytest.raises(SmsError):
            send_sms("9800000001", "test message")


# ═══════════════════════════════════════════════════════════════════════════════
# 12. otp_token cannot be used on /api/auth/me
# ═══════════════════════════════════════════════════════════════════════════════

def test_otp_token_rejected_by_me(client):
    _clear_otps(FRESH_PHONE)
    with patch("routes.otp.send_sms"):
        _send(client, FRESH_PHONE, "signup")

    code = _real_code(FRESH_PHONE, "signup")
    r = _check(client, FRESH_PHONE, "signup", code)
    assert r.status_code == 200
    otp_token = r.json()["otp_token"]

    me = client.get("/api/auth/me", headers=auth(otp_token))
    assert me.status_code == 401
