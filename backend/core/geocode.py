"""
Reverse geocoding via OpenStreetMap Nominatim.

Usage policy compliance:
  - Descriptive User-Agent including contact email (from NOMINATIM_EMAIL env var)
  - Max 1 request/second (enforced by the caller — never call this in a tight loop)
  - 5-second HTTP timeout
  - Never block report creation on failure

Returns (area_name_en, area_name_ne) — either may be None on failure.
"""

import os
import httpx

_NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
_TIMEOUT = 5.0  # seconds


def _user_agent() -> str:
    email = os.environ.get("NOMINATIM_EMAIL", "lightbhandari12@gmail.com")
    return f"SadakSathi/1.0 (contact: {email})"


# ── City name cleaning ────────────────────────────────────────────────────────

# English suffixes/phrases to strip from city names
_EN_STRIP = [
    " Metropolitan City",
    " Sub-Metropolitan City",
    " Municipality",
    " Rural Municipality",
    " Ward No.",
    " Ward",
]

# Common full → short mappings (after stripping)
_EN_SHORT = {
    "Kathmandu": "Kathmandu",
    "Lalitpur": "Lalitpur",
    "Bhaktapur": "Bhaktapur",
    "Pokhara": "Pokhara",
    "Biratnagar": "Biratnagar",
    "Birgunj": "Birgunj",
    "Butwal": "Butwal",
    "Dharan": "Dharan",
    "Hetauda": "Hetauda",
    "Itahari": "Itahari",
}

# Nepali suffixes to strip
_NE_STRIP = [
    " महानगरपालिका",
    " उप-महानगरपालिका",
    " उपमहानगरपालिका",
    " नगरपालिका",
    " गाउँपालिका",
    " वडा नं.",
    " वडा",
]


def _clean_en(name: str) -> str:
    if not name:
        return name
    for suffix in _EN_STRIP:
        if name.endswith(suffix):
            name = name[: -len(suffix)].strip()
    return _EN_SHORT.get(name, name)


def _clean_ne(name: str) -> str:
    if not name:
        return name
    for suffix in _NE_STRIP:
        if name.endswith(suffix):
            name = name[: -len(suffix)].strip()
    return name


def _build_short_name(data: dict, lang: str = "en") -> str | None:
    """
    Extract a human-readable short name from a Nominatim jsonv2 response.

    Priority order for the neighbourhood part:
      suburb > neighbourhood > quarter > village

    City part:
      city > town > county > state_district > state

    Returns "Suburb, City" or just "City".
    Returns None if neither part can be determined.
    """
    addr = data.get("address", {})
    clean = _clean_en if lang == "en" else _clean_ne

    suburb = (
        addr.get("suburb")
        or addr.get("neighbourhood")
        or addr.get("quarter")
        or addr.get("village")
    )
    city = (
        addr.get("city")
        or addr.get("town")
        or addr.get("county")
        or addr.get("state_district")
        or addr.get("state")
    )

    suburb = suburb.strip() if suburb else None
    city   = clean(city.strip()) if city else None

    if suburb and city and suburb.lower() != city.lower():
        return f"{suburb}, {city}"
    if city:
        return city
    if suburb:
        return suburb
    # Last resort: Nominatim's display_name first component
    display = data.get("display_name", "")
    if display:
        return clean(display.split(",")[0].strip())
    return None


def _fetch(lat: float, lon: float, lang: str) -> str | None:
    """Single Nominatim request for one language. Returns short name or None."""
    try:
        with httpx.Client(timeout=_TIMEOUT) as client:
            resp = client.get(
                _NOMINATIM_URL,
                params={
                    "format":         "jsonv2",
                    "lat":            lat,
                    "lon":            lon,
                    "zoom":           16,   # neighbourhood level
                    "addressdetails": 1,
                    "accept-language": lang,
                },
                headers={"User-Agent": _user_agent()},
            )
            resp.raise_for_status()
            return _build_short_name(resp.json(), lang)
    except Exception as exc:
        print(f"[Geocode] fetch({lat}, {lon}, lang={lang}) failed: {exc}")
        return None


def reverse_geocode(lat: float, lon: float) -> tuple[str | None, str | None]:
    """
    Synchronous reverse geocode returning (area_name_en, area_name_ne).

    Makes two Nominatim requests (English then Nepali).
    Call from a threadpool (run_in_threadpool) so it doesn't block the event loop.
    Either value may be None on failure — never raises.

    Rate limit: caller must sleep 1 s between report creations if needed.
    Two requests per report is fine: Nominatim's policy is 1 req/sec total,
    and report creation is naturally throttled by the user_limiter (3/min).
    """
    import time
    en = _fetch(lat, lon, "en")
    time.sleep(1)          # respect Nominatim 1 req/sec between the two calls
    ne = _fetch(lat, lon, "ne")
    return en, ne
