from fastapi import APIRouter, Depends, Query, Request
from starlette.concurrency import run_in_threadpool
from core.security import get_current_user
from core.geocode import reverse_geocode
from core.limiter import user_limiter
from models.user import User

router = APIRouter(prefix="/geo", tags=["geo"])

# In-memory cache keyed by (rounded_lat, rounded_lng)
_cache: dict = {}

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
