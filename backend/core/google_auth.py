"""
Google ID-token verification helper.

Never pass the raw credential to logging calls.
"""

from google.oauth2 import id_token
from google.auth.transport.requests import Request as GoogleRequest


def verify_google_id_token(credential: str) -> dict:
    """
    Verify a Google ID token (the ``credential`` value from One Tap / GIS).

    Returns a dict with keys: sub, email, email_verified, name.
    Raises ValueError on any verification failure.

    The raw credential is never logged.
    """
    # Import here so the settings object is fully initialised before use.
    from core.config import settings

    audience = settings.GOOGLE_CLIENT_ID
    if not audience:
        raise ValueError("GOOGLE_CLIENT_ID is not configured")

    try:
        idinfo = id_token.verify_oauth2_token(
            credential,
            GoogleRequest(),
            audience=audience,
        )
    except Exception as exc:
        # Re-raise as ValueError so callers have a single exception type to catch.
        raise ValueError(f"Token verification failed: {exc}") from exc

    return {
        "sub":            idinfo["sub"],
        "email":          idinfo.get("email", ""),
        "email_verified": bool(idinfo.get("email_verified", False)),
        "name":           idinfo.get("name", ""),
    }
