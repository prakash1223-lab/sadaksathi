from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field, field_validator
from typing import Optional
import re
import hashlib
import hmac

from core.database import get_db
from core.security import hash_password, verify_password, create_access_token, get_current_user, decode_token
from core.limiter import ip_limiter, check_login_attempts, record_failed_login, clear_failed_logins
from core.config import settings
from core.google_auth import verify_google_id_token
from core.privacy import generate_public_id
from models.user import User

router = APIRouter(prefix="/auth", tags=["auth"])


# ── Phone validation helper ───────────────────────────────────────────────────

def _normalize_phone(v: str) -> str:
    """Strip formatting and country code, return 10-digit local number."""
    phone = re.sub(r"[\s\-\(\)]", "", v.strip())
    phone = re.sub(r"^\+?977", "", phone)
    return phone


def _validate_nepal_phone(v: str) -> str:
    """Normalize and validate a Nepal mobile number. Raises ValueError if invalid."""
    phone = _normalize_phone(v)
    if not re.fullmatch(r"9[6-9]\d{8}", phone):
        raise ValueError("Enter a valid Nepal mobile number (e.g. 98XXXXXXXX)")
    return phone


# ── Request / response models ─────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    name: str = Field(min_length=2)
    phone: str
    email: Optional[str] = None
    password: str = Field(min_length=6)
    otp_token: Optional[str] = None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return _validate_nepal_phone(v)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name cannot be empty")
        return v


class LoginRequest(BaseModel):
    phone: str
    password: str

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, v: str) -> str:
        return _normalize_phone(v)


class GoogleLoginRequest(BaseModel):
    credential: str
    phone: Optional[str] = None
    otp_token: Optional[str] = None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_nepal_phone(v)


class UserOut(BaseModel):
    id: int
    name: str
    phone: str
    email: Optional[str]
    is_admin: bool
    has_password: bool = True
    avatar_url: Optional[str] = None
    google_linked: bool = False
    public_id: Optional[str] = None

    class Config:
        from_attributes = True

    @classmethod
    def from_user(cls, user):
        return cls(
            id=user.id,
            name=user.name,
            phone=user.phone,
            email=user.email,
            is_admin=user.is_admin,
            has_password=bool(user.hashed_password and user.hashed_password.strip()),
            avatar_url=user.avatar_url,
            google_linked=bool(user.google_sub),
            public_id=user.public_id or None,
        )


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ── Helpers ───────────────────────────────────────────────────────────────────

_OTP_SIGNUP_INVALID = (
    "Phone verification required. Please ask for a new code."
)


def _validate_signup_otp_token(otp_token: Optional[str], phone: str) -> None:
    """
    When REQUIRE_PHONE_OTP is on, verify that otp_token is a valid, unexpired
    OTP JWT for the given phone with purpose="signup".  Raises HTTP 400 on any
    failure.  When the switch is off, does nothing.
    """
    if not settings.REQUIRE_PHONE_OTP:
        return
    if not otp_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_OTP_SIGNUP_INVALID,
        )
    payload = decode_token(otp_token)
    if (
        not payload
        or payload.get("typ") != "otp"
        or payload.get("purpose") != "signup"
        or payload.get("phone") != phone
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_OTP_SIGNUP_INVALID,
        )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/config")
def auth_config():
    return {"require_phone_otp": settings.REQUIRE_PHONE_OTP}


@router.post("/register", response_model=TokenResponse, status_code=201)
@ip_limiter.limit("3/hour")
def register(request: Request, req: RegisterRequest, db: Session = Depends(get_db)):
    _validate_signup_otp_token(req.otp_token, req.phone)
    if db.query(User).filter(User.phone == req.phone).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This phone number is already registered",
        )
    user = User(
        name=req.name,
        phone=req.phone,
        email=req.email or None,
        hashed_password=hash_password(req.password),
        public_id=generate_public_id(db),
        phone_verified=settings.REQUIRE_PHONE_OTP,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": str(user.id)})
    return {"access_token": token, "user": UserOut.from_user(user)}


@router.post("/login", response_model=TokenResponse)
@ip_limiter.limit("5/minute")
def login(request: Request, req: LoginRequest, db: Session = Depends(get_db)):
    # Check phone-based brute-force limit BEFORE authenticating
    check_login_attempts(req.phone)

    user = db.query(User).filter(User.phone == req.phone).first()
    if not user or not verify_password(req.password, user.hashed_password):
        # Record failed attempt (covers google-only accounts with empty password)
        record_failed_login(req.phone)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid phone number or password",
        )

    # Success — clear any failed-login records for this phone
    clear_failed_logins(req.phone)

    token = create_access_token({"sub": str(user.id)})
    return {"access_token": token, "user": UserOut.from_user(user)}


@router.post("/google")
@ip_limiter.limit("10/minute")
def google_login(request: Request, req: GoogleLoginRequest, db: Session = Depends(get_db)):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google login is not set up",
        )

    # Verify token
    try:
        payload = verify_google_id_token(req.credential)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google sign-in failed",
        )

    if not payload.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google sign-in failed",
        )

    google_sub = payload["sub"]
    email      = payload["email"]
    gname      = payload.get("name", "")

    # Case 1: returning user with this google_sub
    existing = db.query(User).filter(User.google_sub == google_sub).first()
    if existing:
        token = create_access_token({"sub": str(existing.id)})
        return {
            "needs_phone": False,
            "access_token": token,
            "token_type": "bearer",
            "user": UserOut.from_user(existing),
        }

    # Case 2: phone not provided yet — tell client to ask for it
    if not req.phone:
        return {"needs_phone": True, "name": gname, "email": email}

    # Case 3: phone already registered to a different account
    if db.query(User).filter(User.phone == req.phone).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "This phone number is already registered. "
                "Log in with your password, then link Google in Profile."
            ),
        )

    # Case 4: create new user
    # Validate signup OTP when the switch is on.
    _validate_signup_otp_token(req.otp_token, req.phone)

    # Derive name: use Google name if >= 2 chars, else part before @
    name = gname.strip() if len(gname.strip()) >= 2 else email.split("@")[0]
    if len(name) < 2:
        name = "User"

    new_user = User(
        name=name,
        phone=req.phone,
        email=email,
        google_sub=google_sub,
        email_verified=True,
        hashed_password="",
        public_id=generate_public_id(db),
        phone_verified=settings.REQUIRE_PHONE_OTP,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    token = create_access_token({"sub": str(new_user.id)})
    return {
        "needs_phone": False,
        "access_token": token,
        "token_type": "bearer",
        "user": UserOut.from_user(new_user),
    }


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut.from_user(current_user)


# ── Password reset ────────────────────────────────────────────────────────────

_TOKEN_EXPIRED = "This reset session expired. Please ask for a new code."


class ResetPasswordRequest(BaseModel):
    otp_token: str
    new_password: str = Field(min_length=6)

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes (use shorter or ASCII-only characters)")
        return v


@router.post("/reset-password", response_model=TokenResponse)
@ip_limiter.limit("10/hour")
def reset_password(request: Request, req: ResetPasswordRequest, db: Session = Depends(get_db)):
    # 1. Decode and validate the OTP token.
    payload = decode_token(req.otp_token)
    if (
        not payload
        or payload.get("typ") != "otp"
        or payload.get("purpose") != "reset"
        or not payload.get("phone")
        or not payload.get("pwh")
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_TOKEN_EXPIRED)

    phone = payload["phone"]
    token_pwh = payload["pwh"]

    # 2. Look up the user.
    user = db.query(User).filter(User.phone == phone).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_TOKEN_EXPIRED)

    # 3. Verify pwh binds the token to the user's current password hash.
    key = settings.SECRET_KEY.encode()
    msg = f"pwh:{user.id}:{user.hashed_password}".encode()
    expected_pwh = hmac.new(key, msg, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_pwh, token_pwh):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_TOKEN_EXPIRED)

    # 4. Hash the new password.
    new_hash = hash_password(req.new_password)

    # 5. Atomic UPDATE: only succeeds if the password hash hasn't changed since
    #    the token was issued.  This makes the token single-use at the DB level.
    #    Also sets phone_verified=True since the user proved phone ownership.
    from sqlalchemy import text as _text
    result = db.execute(
        _text(
            "UPDATE users SET hashed_password = :new_hash, phone_verified = 1 "
            "WHERE id = :uid AND hashed_password = :old_hash"
        ),
        {"new_hash": new_hash, "uid": user.id, "old_hash": user.hashed_password},
    )
    db.commit()

    if result.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_TOKEN_EXPIRED)

    # 6. Clear any brute-force records and return a fresh access token.
    clear_failed_logins(phone)
    db.refresh(user)
    token = create_access_token({"sub": str(user.id)})
    return {"access_token": token, "user": UserOut.from_user(user)}
