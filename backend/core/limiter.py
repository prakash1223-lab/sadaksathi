"""
Rate-limiting helpers for Tole Sathi.

Key strategies
--------------
- IP-keyed  : used for auth endpoints (login / register).
- User-keyed: used for all authenticated write endpoints, so a shared
              Render proxy IP doesn't pool everyone together.

The limiter uses in-memory storage. Counts reset on dyno restart, which is
acceptable for a single Render instance.

Cloudflare / Render proxy note
-------------------------------
On Render the app sits behind Cloudflare. X-Forwarded-For can be set by
anyone, so reading it directly allows IP spoofing. We use the
cf-connecting-ip header instead: Cloudflare sets it to the real visitor IP
and strips any client-supplied value, so it cannot be forged.
"""

import ipaddress

from slowapi import Limiter
from slowapi.util import get_remote_address
from fastapi import Request, HTTPException, status
from datetime import datetime, timedelta
from collections import defaultdict
from typing import Dict, List


# ── Key functions ─────────────────────────────────────────────────────────────

def _ip_key(request: Request) -> str:
    """
    Return the real client IP.

    Cloudflare sets cf-connecting-ip to the visitor's IP and strips any
    client-supplied header with that name, making it impossible to spoof.
    We validate the value with the ipaddress module (accepts IPv4 and IPv6)
    before trusting it. If the header is absent or not a valid IP address
    (e.g. the app is accessed directly without Cloudflare), we fall back to
    get_remote_address(), which reads request.client.host.
    """
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if cf_ip:
        try:
            ipaddress.ip_address(cf_ip)
            return cf_ip
        except ValueError:
            pass
    return get_remote_address(request) or "unknown"


def _user_key(request: Request) -> str:
    """
    Return 'user:<id>' extracted from the Bearer JWT **without** hitting the
    database.  Falls back to the IP so unauthenticated calls are still bucketed
    (they will be rejected by the normal auth dependency anyway).

    We read the JWT claim directly instead of calling get_current_user() to
    avoid a DB round-trip in the key function.
    """
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:]
        try:
            # Import here to avoid a circular import at module load time.
            from core.security import decode_token
            payload = decode_token(token)
            if payload and payload.get("sub"):
                return f"user:{payload['sub']}"
        except Exception:
            pass
    # Fallback to IP (unauthenticated request)
    return _ip_key(request)


# ── Limiter instances ─────────────────────────────────────────────────────────

#: IP-keyed limiter — for public endpoints (login, register, GET routes).
ip_limiter = Limiter(key_func=_ip_key)

#: User-keyed limiter — for authenticated write endpoints.
user_limiter = Limiter(key_func=_user_key)


# ── Login brute-force protection ─────────────────────────────────────────────

#: In-memory store: phone -> list of failed-login timestamps
_failed_logins: Dict[str, List[datetime]] = defaultdict(list)

FAILED_LOGIN_LIMIT = 10          # max failed attempts per hour
FAILED_LOGIN_WINDOW = timedelta(hours=1)


def check_login_attempts(phone: str) -> None:
    """
    Raise 429 if this phone number has >= FAILED_LOGIN_LIMIT failed attempts
    in the last hour.  Call this BEFORE authenticating in the login endpoint.
    """
    now = datetime.utcnow()
    # Remove expired entries
    _failed_logins[phone] = [
        t for t in _failed_logins[phone]
        if now - t < FAILED_LOGIN_WINDOW
    ]
    if len(_failed_logins[phone]) >= FAILED_LOGIN_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts for this account. Try again in 1 hour.",
        )


def record_failed_login(phone: str) -> None:
    """Record a failed login attempt for this phone number."""
    _failed_logins[phone].append(datetime.utcnow())


def clear_failed_logins(phone: str) -> None:
    """Clear all failed login records for this phone (call on successful login)."""
    _failed_logins.pop(phone, None)

