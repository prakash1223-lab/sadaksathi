from fastapi import APIRouter, Depends, Query, Request
from starlette.concurrency import run_in_threadpool
from core.security import get_current_user, get_optional_user
from core.geocode import reverse_geocode
from core.limiter import user_limiter, ip_limiter
from models.user import User
from typing import Optional
import httpx

router = APIRouter(prefix="/geo", tags=["geo"])

# In-memory cache keyed by (rounded_lat, rounded_lng)
_cache: dict = {}
# In-memory cache for forward geocode results
_search_cache: dict = {}

@router.get("/reverse")
@user_limiter.limit("30/minute")
async def reverse_geocode_endpoint(
    request: Request,
    lat: float = Query(...),
    lng: float = Query(...),
    current_user: User = Depends(get_current_user),
):
    key = (round(lat, 4), round(lng, 4))
    if key in _cache:
        return _cache[key]
    area_en, area_ne = await run_in_threadpool(reverse_geocode, lat, lng)
    result = {"area_name": area_en, "area_name_ne": area_ne}
    _cache[key] = result
    return result


@router.get("/search")
@ip_limiter.limit("60/minute")
async def forward_geocode_search(
    request: Request,
    q: str = Query(..., min_length=1, max_length=200),
):
    """Forward geocode: search for a place name via Nominatim (Nepal-focused).
    Proxied through the backend — never called client-direct."""
    q_stripped = q.strip()
    if not q_stripped:
        return []

    if q_stripped in _search_cache:
        return _search_cache[q_stripped]

    nominatim_url = "https://nominatim.openstreetmap.org/search"
    params = {
        "q": q_stripped,
        "format": "jsonv2",
        "limit": 5,
        "countrycodes": "np",
        "addressdetails": 1,
    }
    headers = {"User-Agent": "SadakSathi/1.0 (civic issue reporting app, Nepal)"}

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(nominatim_url, params=params, headers=headers)
            resp.raise_for_status()
            data = resp.json()
    except Exception:
        return []

    result = [
        {
            "display_name": item.get("display_name", ""),
            "lat": float(item.get("lat", 0)),
            "lon": float(item.get("lon", 0)),
            "place_id": item.get("place_id"),
        }
        for item in data
    ]

    _search_cache[q_stripped] = result
    return result
