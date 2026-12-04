"""
Reverse geocoding via OpenStreetMap Nominatim.

Usage policy compliance:
  - Descriptive User-Agent including contact email (from NOMINATIM_EMAIL env var)
  - Max 1 request/second (enforced by the caller — never call this in a tight loop)
  - 5-second HTTP timeout
  - Never block report creation on failure

Returns a short "Suburb, City" string, or None on any error.
"""

import os
import httpx

_NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
_TIMEOUT = 5.0  # seconds


def _user_agent() -> str:
    email = os.environ.get("NOMINATIM_EMAIL", "admin@sadaksathi.app")
    return f"SadakSathi/1.0 (contact: {email})"


def _build_short_name(data: dict) -> str | None:
    """
    Extract a human-readable short name from a Nominatim jsonv2 response.

    Priority order for the neighbourhood part:
      suburb > neighbourhood > quarter > village > town > county

    City part:
      city > town > county > state_district > state

    Returns "Suburb, City" or just "City" if no suburb-level name is found.
    Returns None if neither part can be determined.
    """
    addr = data.get("address", {})

    suburb = (
        addr.get("suburb")
        or addr.get("neighbourhood")
        or addr.get("quarter")
        or addr.get("village")
        or addr.get("town")
        or addr.get("county")
    )
    city = (
        addr.get("city")
        or addr.get("town")
        or addr.get("county")
        or addr.get("state_district")
        or addr.get("state")
    )

    if suburb and city and suburb.lower() != city.lower():
        return f"{suburb}, {city}"
    if city:
        return city
    if suburb:
        return suburb
    # Last resort: Nominatim's display_name first component
    display = data.get("display_name", "")
    if display:
        return display.split(",")[0].strip()
    return None


def reverse_geocode(lat: float, lon: float) -> str | None:
    """
    Synchronous reverse geocode.  Call from a threadpool (run_in_threadpool)
    so it doesn't block the async event loop.

    Returns a short area name string, or None on any failure.
    """
    try:
        with httpx.Client(timeout=_TIMEOUT) as client:
            resp = client.get(
                _NOMINATIM_URL,
                params={
                    "format": "jsonv2",
                    "lat": lat,
                    "lon": lon,
                    "zoom": 16,          # neighbourhood level
                    "addressdetails": 1,
                },
                headers={"User-Agent": _user_agent()},
            )
            resp.raise_for_status()
            data = resp.json()
            return _build_short_name(data)
    except Exception as exc:
        print(f"[Geocode] reverse_geocode({lat}, {lon}) failed: {exc}")
        return None
