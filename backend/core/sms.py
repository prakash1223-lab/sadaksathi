"""
SMS helper using the Sparrow SMS API.

Behaviour:
  - SPARROW_TOKEN set       → POST to Sparrow API; raise SmsError on failure.
  - SPARROW_TOKEN empty + NOT on cloud → print the message to the terminal.
  - SPARROW_TOKEN empty + on cloud     → raise SmsError (token missing).

The token and the OTP code are NEVER logged or included in exception messages.
"""

import httpx

from core.config import settings, _IS_CLOUD

SPARROW_API_URL = "https://api.sparrowsms.com/v2/sms/"


class SmsError(Exception):
    """Raised when an SMS cannot be delivered."""


def send_sms(phone: str, text: str) -> None:
    """Send *text* to *phone*.  Raises SmsError on delivery failure."""
    token = settings.SPARROW_TOKEN

    if token:
        # --- real send ---
        try:
            response = httpx.post(
                SPARROW_API_URL,
                data={
                    "token": token,
                    "from": settings.SPARROW_FROM,
                    "to": phone,
                    "text": text,
                },
                timeout=10,
            )
        except httpx.TimeoutException:
            raise SmsError("SMS gateway timed out")
        except httpx.RequestError:
            raise SmsError("SMS gateway unreachable")

        if response.status_code != 200:
            raise SmsError("SMS gateway returned an error")

        # Sparrow also embeds a response_code in the JSON body when present
        try:
            body = response.json()
            rc = body.get("response_code")
            if rc is not None and int(rc) != 200:
                raise SmsError("SMS gateway rejected the request")
        except (ValueError, TypeError, AttributeError):
            pass  # non-JSON or missing field → treat HTTP 200 as success

        return

    # --- token not set ---
    if _IS_CLOUD:
        raise SmsError("SMS token is not configured")

    # Local dev: print to terminal so developers can read the OTP
    print(f"[SMS → {phone}] {text}")
