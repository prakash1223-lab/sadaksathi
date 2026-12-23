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
import logging
import secrets
import threading
from datetime import datetime, timedelta, timezone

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

logger = logging.getLogger(__name__)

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

# ── Per-phone send lock ───────────────────────────────────────────────────────
# Held from the DB limit check through the new-row commit so parallel requests
# cannot both slip past the limits.

_send_lock = threading.Lock()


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


def _as_utc(dt: datetime) -> datetime:
    """Return *dt* with UTC attached. If tzinfo is already set, leave it alone."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _check_send_limit(phone: str, db: Session) -> None:
    """
    DB-backed per-phone rate-limit check.  Must be called while holding
    _send_lock so the check and the subsequent INSERT are atomic.

    Counts rows in phone_otps for *phone* (both purposes) within the last hour
    to enforce the 60-second gap and 3-per-hour cap.  Raises HTTPException(429)
    when either limit is exceeded.
    """
    now = _now_utc()
    cutoff_1h = now - timedelta(hours=1)

    recent = (
        db.query(PhoneOtp)
        .filter(PhoneOtp.phone == phone, PhoneOtp.sent_at >= cutoff_1h)
        .order_by(PhoneOtp.sent_at.desc())
        .all()
    )

    # 60-second gap check
    if recent:
        last_sent = _as_utc(recent[0].sent_at)
        gap = (now - last_sent).total_seconds()
        if gap < _SEND_GAP_SECONDS:
            wait = int(_SEND_GAP_SECONDS - gap) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait} seconds before requesting another code.",
            )

    # 3-per-hour check
    if len(recent) >= _SEND_MAX_PER_HOUR:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many codes requested. Please try again in an hour.",
        )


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

    # 0. When the switch is off, signup OTPs are not available — return 400
    #    immediately so no row is created and no SMS is sent.
    if purpose == "signup" and not settings.REQUIRE_PHONE_OTP:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone verification is not available",
        )

    # 1. For signup: reject if phone is already registered.
    if purpose == "signup":
        if db.query(User).filter(User.phone == phone).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This phone number is already registered",
            )

    # 2. Check per-phone rate limits and insert row under lock so the check
    #    and the INSERT are atomic against parallel requests.
    with _send_lock:
        _check_send_limit(phone, db)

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
        except SmsError as exc:
            logger.error("SMS delivery failed: %s", exc)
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
            except SmsError as exc:
                logger.error("SMS delivery failed: %s", exc)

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
    if _as_utc(row.expires_at) < now:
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
    claims: dict = {"phone": phone, "purpose": purpose, "typ": "otp"}

    # For reset: embed a binding hash so the token is single-use at the
    # password level.  The hash is HMAC-SHA256(SECRET_KEY, "pwh:{id}:{hashed_password}")
    # so it becomes invalid the moment the password changes.
    if purpose == "reset":
        user = db.query(User).filter(User.phone == phone).first()
        if user:
            key = settings.SECRET_KEY.encode()
            msg = f"pwh:{user.id}:{user.hashed_password}".encode()
            claims["pwh"] = hmac.new(key, msg, hashlib.sha256).hexdigest()

    otp_token = create_access_token(
        claims,
        expires_delta=timedelta(minutes=_OTP_JWT_EXPIRE_MINUTES),
    )
    return {"otp_token": otp_token}
