"""
OTP routes — /api/auth/otp/send and /api/auth/otp/check.

Flow
----
POST /send   {phone, purpose}  → generates a 6-digit OTP, stores its HMAC-SHA256
             hash, and delivers it via SMS.
POST /check  {phone, purpose, code}  → verifies and returns a short-lived JWT
             with typ="otp" that the caller can use to authenticate the action
             (e.g. complete signup or reset password).
"""

import hashlib
import hmac
import secrets
import threading
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from typing import DefaultDict, List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from pydantic import BaseModel, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from core.config import settings
from core.database import get_db
from core.limiter import ip_limiter
from core.security import create_access_token
from core.sms import SmsError, send_sms
from models.otp import PhoneOtp
from models.user import User
from routes.auth import _validate_nepal_phone

router = APIRouter(prefix="/auth/otp", tags=["otp"])

# ── Constants ─────────────────────────────────────────────────────────────────

_PURPOSES = {"signup", "reset"}
_SEND_GAP_SECONDS = 60
_SEND_MAX_PER_HOUR = 3
_OTP_TTL_MINUTES = 5
_MAX_ATTEMPTS = 5
_OTP_JWT_EXPIRE_MINUTES = 10
_CLEANUP_HOURS = 24

# SMS text template (keep under 160 characters)
_SMS_TEMPLATE = "Tole Sathi code: {code}. Valid for 5 minutes. Do not share it."

# ── Per-phone in-memory rate-limit state  ─────────────────────────────────────
# Protected by _send_lock so parallel requests cannot both slip through.

_send_lock = threading.Lock()

# phone → list of UTC datetimes when a send was recorded
_send_times: DefaultDict[str, List[datetime]] = defaultdict(list)


# ── Request models ────────────────────────────────────────────────────────────

class SendRequest(BaseModel):
    phone: str
    purpose: str

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return _validate_nepal_phone(v)

    @field_validator("purpose")
    @classmethod
    def validate_purpose(cls, v: str) -> str:
        if v not in _PURPOSES:
            raise ValueError("purpose must be 'signup' or 'reset'")
        return v


class CheckRequest(BaseModel):
    phone: str
    purpose: str
    code: str

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return _validate_nepal_phone(v)

    @field_validator("purpose")
    @classmethod
    def validate_purpose(cls, v: str) -> str:
        if v not in _PURPOSES:
            raise ValueError("purpose must be 'signup' or 'reset'")
        return v


# ── Helpers ───────────────────────────────────────────────────────────────────

def _hash_code(phone: str, purpose: str, code: str) -> str:
    """HMAC-SHA256(SECRET_KEY, phone:purpose:code) → hex string."""
    key = settings.SECRET_KEY.encode()
    msg = f"{phone}:{purpose}:{code}".encode()
    return hmac.new(key, msg, hashlib.sha256).hexdigest()


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _check_and_record_send_limit(phone: str) -> None:
    """
    Must be called while holding _send_lock.
    Raises HTTPException(429) if either per-phone limit is exceeded.
    Appends the current timestamp on success.
    """
    now = _now_utc()
    times = _send_times[phone]

    # Prune entries outside the rolling 1-hour window
    cutoff_1h = now - timedelta(hours=1)
    times[:] = [t for t in times if t > cutoff_1h]

    # 60-second gap check
    if times:
        last = max(times)
        gap = (now - last).total_seconds()
        if gap < _SEND_GAP_SECONDS:
            wait = int(_SEND_GAP_SECONDS - gap) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait} seconds before requesting another code.",
            )

    # 3-per-hour check
    if len(times) >= _SEND_MAX_PER_HOUR:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many codes requested. Please try again in an hour.",
        )

    times.append(now)


def _cleanup_old_rows(phone: str, db: Session) -> None:
    """Delete rows for this phone older than 24 hours."""
    cutoff = _now_utc() - timedelta(hours=_CLEANUP_HOURS)
    db.query(PhoneOtp).filter(
        PhoneOtp.phone == phone,
        PhoneOtp.sent_at < cutoff,
    ).delete(synchronize_session=False)
    db.commit()


# ── POST /send ────────────────────────────────────────────────────────────────

@router.post("/send", status_code=200)
@ip_limiter.limit("10/hour")
def send_otp(
    request: Request,
    req: SendRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    phone = req.phone
    purpose = req.purpose

    # 1. For signup: reject if phone is already registered.
    if purpose == "signup":
        if db.query(User).filter(User.phone == phone).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This phone number is already registered",
            )

    # 2. Check + record per-phone rate limits (atomic under lock).
    with _send_lock:
        _check_and_record_send_limit(phone)

    # 3. Housekeeping: remove old rows.
    _cleanup_old_rows(phone, db)

    # 4. Generate OTP code and store hashed row.
    code = "".join(str(secrets.randbelow(10)) for _ in range(6))
    code_hash = _hash_code(phone, purpose, code)
    now = _now_utc()
    expires_at = now + timedelta(minutes=_OTP_TTL_MINUTES)

    row = PhoneOtp(
        phone=phone,
        purpose=purpose,
        code_hash=code_hash,
        expires_at=expires_at,
        sent_at=now,
        attempts=0,
    )
    db.add(row)
    db.commit()

    sms_text = _SMS_TEMPLATE.format(code=code)

    # 5. Send SMS (or queue it).
    if purpose == "signup":
        # Send directly; propagate SmsError as 502.
        try:
            send_sms(phone, sms_text)
        except SmsError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not send SMS. Try again later.",
            )
        return {"detail": "OTP sent"}

    # purpose == "reset"
    # Send only if phone is registered, via BackgroundTasks so timing
    # and SMS errors do not reveal whether the number exists.
    is_registered = db.query(User).filter(User.phone == phone).first() is not None

    if is_registered:
        def _bg_send(p: str, t: str) -> None:
            try:
                send_sms(p, t)
            except SmsError:
                pass  # silently swallow — do not leak registration status

        background_tasks.add_task(_bg_send, phone, sms_text)

    # Return identical response regardless of registration status.
    return {"detail": "If this number is registered, an OTP has been sent."}


# ── POST /check ───────────────────────────────────────────────────────────────

@router.post("/check", status_code=200)
@ip_limiter.limit("20/hour")
def check_otp(
    request: Request,
    req: CheckRequest,
    db: Session = Depends(get_db),
):
    phone = req.phone
    purpose = req.purpose
    code = req.code

    _GENERIC_ERROR = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Wrong or expired code",
    )

    # 1. Fetch only the newest row for this phone+purpose.
    row = (
        db.query(PhoneOtp)
        .filter(PhoneOtp.phone == phone, PhoneOtp.purpose == purpose)
        .order_by(PhoneOtp.sent_at.desc())
        .first()
    )
    if not row:
        raise _GENERIC_ERROR

    # 2. Pre-checks (without consuming an attempt).
    now = _now_utc()
    if row.expires_at.replace(tzinfo=timezone.utc) < now:
        raise _GENERIC_ERROR
    if row.used_at is not None:
        raise _GENERIC_ERROR
    if row.attempts >= _MAX_ATTEMPTS:
        raise _GENERIC_ERROR

    # 3. Atomically increment attempts (guards against concurrent requests and
    #    ensures we never go past 5 without a valid code).
    updated = db.execute(
        text(
            "UPDATE phone_otps SET attempts = attempts + 1 "
            "WHERE id = :id AND attempts < :max AND used_at IS NULL"
        ),
        {"id": row.id, "max": _MAX_ATTEMPTS},
    ).rowcount
    db.commit()

    if updated == 0:
        # Either already at max attempts, or already used — treat as generic error.
        raise _GENERIC_ERROR

    # 4. Compare code using constant-time comparison.
    expected_hash = _hash_code(phone, purpose, code)
    if not hmac.compare_digest(expected_hash, row.code_hash):
        raise _GENERIC_ERROR

    # 5. Mark as used (only one request wins the race).
    marked = db.execute(
        text(
            "UPDATE phone_otps SET used_at = :now "
            "WHERE id = :id AND used_at IS NULL"
        ),
        {"id": row.id, "now": now.isoformat()},
    ).rowcount
    db.commit()

    if marked == 0:
        # Another concurrent request already consumed this OTP.
        raise _GENERIC_ERROR

    # 6. Issue short-lived OTP JWT (no "sub" claim).
    otp_token = create_access_token(
        {"phone": phone, "purpose": purpose, "typ": "otp"},
        expires_delta=timedelta(minutes=_OTP_JWT_EXPIRE_MINUTES),
    )
    return {"otp_token": otp_token}
