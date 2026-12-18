from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query, Request
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_ as _sql_or, and_ as _sql_and, func as _sql_func
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timedelta, timezone
import os, uuid, math, json

from core.database import get_db
from core.security import get_current_user, get_current_admin, get_optional_user
from core.config import settings
from core.notifications import create_notification
from core.storage import upload_photo, delete_photo
from core.limiter import ip_limiter, user_limiter
from core.photo import process_photo
from core.categories import LEGACY_TYPE_MAP, CATEGORIES
from core.privacy import (
    is_privileged,
    coords_for,
    serialize_report,
    exclude_anonymous,
    sql_exclude_anonymous,
    _is_hidden,
    sql_comment_visible,
    BLUR_PAD_DEGREES,
)
from models.report import Report, SeverityEnum, StatusEnum
from models.user import User
from models.upvote import Upvote
from models.comment import Comment

router = APIRouter(prefix="/reports", tags=["reports"])

AFFECTED_ALLOWED = {'motorbikes', 'pedestrians', 'vehicles', 'cyclists', 'school_area', 'public_transport'}

# Build reverse map: (category, subcategory) -> damage_type key
_REVERSE_LEGACY_MAP = {v: k for k, v in LEGACY_TYPE_MAP.items()}


# â”€â”€ Schemas â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

class DescribeRequest(BaseModel):
    category: str
    subcategory: str
    severity: str
    user_text: Optional[str] = None
    language: str = 'en'

class ReporterOut(BaseModel):
    id: int
    name: str
    phone: str
    avatar_url: Optional[str] = None
    class Config:
        from_attributes = True

class ReportOut(BaseModel):
    id: int
    title: str
    description: Optional[str]
    latitude: float
    longitude: float
    address: Optional[str]
    area_name: Optional[str]
    area_name_ne: Optional[str]
    severity: str          # str not SeverityEnum: v2 reports store 'dangerous'/'serious'/'minor'; old store 'high'/'medium'/'low'
    status: StatusEnum
    damage_type: Optional[str]
    category: Optional[str]
    subcategory: Optional[str]
    is_anonymous: bool
    photo_url: Optional[str]
    after_photo_url: Optional[str]
    upvotes: int
    ai_confidence: Optional[float]
    reporter_id: int
    reporter: ReporterOut
    created_at: datetime
    updated_at: datetime
    fixed_at: Optional[datetime]
    extra_photo_urls: Optional[str]
    has_upvoted: bool = False
    comment_count: int = 0
    is_hidden: bool = False
    class Config:
        from_attributes = True

class ReportV2Out(BaseModel):
    id: int
    title: str
    area_name: Optional[str]
    area_name_ne: Optional[str]
    severity: str
    status: str
    photo_url: Optional[str]
    is_anonymous: bool
    created_at: datetime
    class Config:
        from_attributes = True
class ReportUpdate(BaseModel):
    status: Optional[StatusEnum] = None
    damage_type: Optional[str] = None
    severity: Optional[str] = None  # accepts both v2 (minor/serious/dangerous) and legacy (low/medium/high)


# â”€â”€ Endpoints â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

# Accepted severity values: v2 (minor/serious/dangerous) + legacy (low/medium/high)
SEVERITY_ALLOWED = {'minor', 'serious', 'dangerous', 'low', 'medium', 'high'}

# legacy â†’ v2 translation (the AI suggests legacy values)
_LEGACY_TO_V2 = {'low': 'minor', 'medium': 'serious', 'high': 'dangerous'}

@router.post("/describe")
@user_limiter.limit("10/hour")
async def describe_report(
    request: Request,
    body: DescribeRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Report wizard (v2) step 2 â€” generate a 1-2 sentence description using Gemini.

    Sends category, subcategory, severity, and optional user text to Gemini.
    Returns { "description": "..." } or { "description": null, "error": "..." }
    on failure (always HTTP 200, never 500).
    """
    import re as _re
    from ai.classifier import _get_key, _is_valid_key, _call_gemini

    api_key = _get_key()
    if not _is_valid_key(api_key):
        return {"description": None, "error": "Could not generate description"}

    try:
        lang_instruction = (
            "Write the description in Nepali." if body.language == "np" else "Write the description in English."
        )

        parts_text = [
            f"Category: {body.category}",
            f"Subcategory: {body.subcategory}",
            f"Severity: {body.severity}",
        ]
        if body.user_text and body.user_text.strip():
            parts_text.append(f"User notes: {body.user_text.strip()}")

        prompt = (
            "You are a civic issue reporting assistant for the Tole Sathi app in Nepal. "
            "Write 1-2 clear, factual sentences describing the civic issue based only on the "
            "information given below. Do NOT invent details, locations, times, or names not provided. "
            f"{lang_instruction}\n\n"
            + "\n".join(parts_text)
            + "\n\nReturn only the description text, no labels or JSON."
        )

        text = _call_gemini(api_key, [{"text": prompt}])
        text = text.strip()
        if not text:
            return {"description": None, "error": "Could not generate description"}

        return {"description": text}

    except Exception as e:
        print(f"[AI] describe_report failed: {e}")
        return {"description": None, "error": "Could not generate description"}


@router.get("/weekly-counts")
def weekly_counts(
    request: Request,
    db: Session = Depends(get_db),
):
    """Public endpoint: Open/In-progress/Fixed counts for public (non-anonymous)
    reports created in the last 7 days. No auth required."""
    since = datetime.now(timezone.utc) - timedelta(days=7)
    base = (
        db.query(Report)
        .filter(
            sql_exclude_anonymous(),
            Report.created_at >= since,
        )
    )
    open_count      = base.filter(Report.status == "pending").count()
    in_progress_count = base.filter(Report.status == "in_progress").count()
    fixed_count     = base.filter(Report.status == "fixed").count()
    return {"open": open_count, "in_progress": in_progress_count, "fixed": fixed_count}


@router.get("", response_model=List[ReportOut])
def list_reports(
    request: Request,
    status: Optional[StatusEnum] = None,
    severity: Optional[str] = None,
    min_lat: Optional[float] = Query(None),
    max_lat: Optional[float] = Query(None),
    min_lng: Optional[float] = Query(None),
    max_lng: Optional[float] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, le=100),
    # â”€â”€ New explore params â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    sort: Optional[str] = Query(None),           # latest | popular | nearby
    category: Optional[str] = Query(None),       # filter by category
    q: Optional[str] = Query(None),              # full-text search
    public_only: Optional[bool] = Query(None),   # exclude anonymous for everyone
    lat: Optional[float] = Query(None),          # for nearby sort
    lng: Optional[float] = Query(None),          # for nearby sort
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    # Map v2 severity names to their legacy equivalents so a single filter
    # value catches both old (high/medium/low) and new (dangerous/serious/minor) rows.
    _SEV_ALIASES: dict[str, list[str]] = {
        "dangerous": ["dangerous", "high"],
        "serious":   ["serious",   "medium"],
        "minor":     ["minor",     "low"],
        "high":      ["dangerous", "high"],
        "medium":    ["serious",   "medium"],
        "low":       ["minor",     "low"],
    }
    dbq = db.query(Report).options(joinedload(Report.reporter))
    if status:   dbq = dbq.filter(Report.status == status)
    if severity:
        allowed = _SEV_ALIASES.get(severity, [severity])
        dbq = dbq.filter(Report.severity.in_(allowed))
    # public_only=true excludes anonymous reports for everyone including admins.
    if public_only:
        dbq = dbq.filter(sql_exclude_anonymous())
    elif not (current_user and current_user.is_admin):
        # Anonymous reports are invisible to everyone except the owner (profile)
        # and admins (admin views).
        dbq = exclude_anonymous(dbq)

    # â”€â”€ Category filter â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if category:
        # Matches reports where category == param OR
        # (category IS NULL AND LEGACY_TYPE_MAP maps damage_type to this category)
        legacy_damage_types = [
            dt for dt, pair in LEGACY_TYPE_MAP.items() if pair[0] == category
        ]
        if legacy_damage_types:
            dbq = dbq.filter(
                _sql_or(
                    Report.category == category,
                    _sql_and(
                        Report.category.is_(None),
                        Report.damage_type.in_(legacy_damage_types),
                    ),
                )
            )
        else:
            dbq = dbq.filter(Report.category == category)

    # â”€â”€ Full-text search â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if q:
        pattern = f"%{q}%"
        dbq = dbq.filter(
            _sql_or(
                Report.area_name.ilike(pattern),
                Report.area_name_ne.ilike(pattern),
                Report.description.ilike(pattern),
                Report.category.ilike(pattern),
            )
        )

    # Bbox filter: apply when any bbox param is provided.
    #
    # The SQL query only fetches a PADDED SUPERSET (each bound widened by
    # ~550 m, more than the max 500 m blur). Membership is then decided in
    # Python on the coordinates the viewer is allowed to *see* (blurred for
    # public viewers of blur-enabled reports). This matters: filtering on
    # the exact stored coordinates would let a caller binary-search the box
    # boundaries and recover the true position of a blurred report, even
    # though the returned pin is blurred. Filtering on the displayed
    # position leaks nothing beyond what the response itself shows.
    has_bbox = (
        min_lat is not None and max_lat is not None
        and min_lng is not None and max_lng is not None
    )

    # â”€â”€ Sort â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    # For bbox queries we continue to handle sorting after the box filter.
    # For non-bbox, apply DB-level sort where possible.
    sort = (sort or 'latest').lower()

    if has_bbox:
        dbq = dbq.filter(
            Report.latitude.between(min_lat - BLUR_PAD_DEGREES, max_lat + BLUR_PAD_DEGREES),
            Report.longitude.between(min_lng - BLUR_PAD_DEGREES, max_lng + BLUR_PAD_DEGREES),
        )
        rows = dbq.order_by(Report.created_at.desc()).all()
        in_box = []
        for report in rows:
            dlat, dlng = coords_for(report, current_user)
            if min_lat <= dlat <= max_lat and min_lng <= dlng <= max_lng:
                in_box.append(report)
        reports_all = in_box
    else:
        if sort == 'popular':
            rows = dbq.order_by(Report.upvotes.desc()).all()
        elif sort == 'nearby' and lat is not None and lng is not None:
            rows = dbq.all()
        else:
            rows = dbq.order_by(Report.created_at.desc()).all()
        reports_all = rows

    # Python-level sort for nearby (must use displayed coords)
    if sort == 'nearby' and lat is not None and lng is not None:
        def _haversine(lat1, lon1, lat2, lon2):
            R = 6371000
            phi1, phi2 = math.radians(lat1), math.radians(lat2)
            dphi = math.radians(lat2 - lat1)
            dlambda = math.radians(lon2 - lon1)
            a = (math.sin(dphi / 2) ** 2
                 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2)
            return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

        reports_all = sorted(
            reports_all,
            key=lambda r: _haversine(lat, lng, *coords_for(r, current_user)),
        )

    # Apply paging after all in-Python sorting
    reports = reports_all[skip: skip + limit]

    # â”€â”€ Fetch upvoted_ids and comment_counts for the result set â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    report_ids = [r.id for r in reports]

    upvoted_ids: set = set()
    if current_user and report_ids:
        upvotes = (
            db.query(Upvote.report_id)
            .filter(Upvote.user_id == current_user.id, Upvote.report_id.in_(report_ids))
            .all()
        )
        upvoted_ids = {row[0] for row in upvotes}

    comment_counts: dict = {}
    if report_ids:
        counts = (
            db.query(Comment.report_id, _sql_func.count(Comment.id))
            .filter(Comment.report_id.in_(report_ids))
            .filter(sql_comment_visible())
            .group_by(Comment.report_id)
            .all()
        )
        comment_counts = {row[0]: row[1] for row in counts}

    return [serialize_report(report, current_user, upvoted_ids, comment_counts) for report in reports]


class HeatmapPoint(BaseModel):
    lat: float
    lng: float
    intensity: float

@router.get("/heatmap", response_model=List[HeatmapPoint])
@ip_limiter.limit("120/minute")
def get_heatmap(request: Request, db: Session = Depends(get_db)):
    # Old reports store SeverityEnum values (low/medium/high);
    # v2 reports store plain strings (minor/serious/dangerous).
    intensity_map = {
        SeverityEnum.low: 0.3, SeverityEnum.medium: 0.6, SeverityEnum.high: 1.0,
        "low": 0.3, "medium": 0.6, "high": 1.0,
        "minor": 0.3, "serious": 0.6, "dangerous": 1.0,
    }
    reports = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(sql_exclude_anonymous())
        .all()
    )
    points = []
    for r in reports:
        lat, lng = coords_for(r, None)
        points.append(
            {
                "lat": lat,
                "lng": lng,
                "intensity": intensity_map.get(r.severity, 0.5),
            }
        )
    return points


@router.get("/nearby")
@user_limiter.limit("60/minute")
async def get_nearby_reports(
    request: Request,
    lat: float = Query(...),
    lng: float = Query(...),
    category: str = Query(...),
    radius: float = Query(50, gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns up to 3 pending/in_progress reports of the same category within radius metres.

    Distances are computed from the *displayed* (privacy-blurred where
    applicable) coordinates, so public callers can never sort or filter by
    the exact distance, and blurred pins never reveal the true position.
    """
    # Widen the candidate window by the blur radius so reports whose exact
    # position lies just outside still enter the candidate set.
    lat_delta = (radius + 500) / 111320
    lng_delta = (radius + 500) / (111320 * math.cos(lat * math.pi / 180))

    candidates = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(
            Report.status.in_([StatusEnum.pending, StatusEnum.in_progress]),
            sql_exclude_anonymous(),
            Report.latitude.between(lat - lat_delta, lat + lat_delta),
            Report.longitude.between(lng - lng_delta, lng + lng_delta),
        )
        .all()
    )

    # Category matching: direct or via legacy type map
    def matches_category(report):
        if report.category is not None:
            return report.category == category
        if report.damage_type:
            mapped = LEGACY_TYPE_MAP.get(report.damage_type)
            if mapped:
                return mapped[0] == category
        return False

    # Haversine distance in metres
    def haversine(lat1, lon1, lat2, lon2):
        R = 6371000
        phi1, phi2 = math.radians(lat1), math.radians(lat2)
        dphi = math.radians(lat2 - lat1)
        dlambda = math.radians(lon2 - lon1)
        a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2)**2
        return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

    results = []
    for report in candidates:
        if not matches_category(report):
            continue
        # Distance is always measured from the coordinates this viewer is
        # allowed to see (blurred for public when privacy_blur_location).
        display_lat, display_lng = coords_for(report, current_user)
        dist = haversine(lat, lng, display_lat, display_lng)
        if dist <= radius:
            already_upvoted = (
                db.query(Upvote)
                .filter(Upvote.report_id == report.id, Upvote.user_id == current_user.id)
                .first() is not None
            )
            results.append({
                "id": report.id,
                "category": report.category,
                "subcategory": report.subcategory,
                "area_name": report.area_name,
                "photo_url": report.photo_url,
                "upvote_count": report.upvotes,
                "created_at": report.created_at.isoformat() if report.created_at else None,
                "distance_m": round(dist, 1),
                "already_upvoted": already_upvoted,
                "is_own": report.reporter_id == current_user.id,
            })

    results.sort(key=lambda r: r["distance_m"])
    return results[:3]


@router.get("/{report_id}", response_model=ReportOut)
def get_report(
    request: Request,
    report_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    from sqlalchemy import func as _func

    def _fetch_upvoted_and_counts(report):
        upvoted_ids: set = set()
        if current_user:
            exists = (
                db.query(Upvote)
                .filter(Upvote.user_id == current_user.id, Upvote.report_id == report.id)
                .first()
            )
            if exists:
                upvoted_ids = {report.id}
        count_row = (
            db.query(_func.count(Comment.id))
            .filter(Comment.report_id == report.id)
            .filter(sql_comment_visible())
            .scalar()
        )
        comment_counts = {report.id: count_row or 0}
        return upvoted_ids, comment_counts

    # Try to find a non-anonymous report first (the common path).
    report = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(Report.id == report_id, sql_exclude_anonymous())
        .first()
    )
    if report:
        upvoted_ids, comment_counts = _fetch_upvoted_and_counts(report)
        return serialize_report(report, current_user, upvoted_ids, comment_counts)

    # Row exists but is anonymous â€” allow owner and admin.
    report = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(Report.id == report_id)
        .first()
    )
    if report and is_privileged(current_user, report):
        upvoted_ids, comment_counts = _fetch_upvoted_and_counts(report)
        return serialize_report(report, current_user, upvoted_ids, comment_counts)

    raise HTTPException(status_code=404, detail="Report not found")


@router.post("/analyze")
@user_limiter.limit("20/hour")
@user_limiter.limit("20/day")
async def analyze_report_photo(
    request: Request,
    photo: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """
    Report wizard (v2) step 1 â€” AI category suggestion for ONE photo.

    Rate-limited to 20/hour and 20/day per user.

    Returns:
        {"category", "subcategory", "description", "confidence", "ai_status"}
        ai_status: "ok"          â€” Gemini ran (category may still be null = no issue found)
                   "unavailable" â€” Gemini unreachable / all models 503-429 / timeout
                   "error"       â€” unexpected exception

    Never returns HTTP 500. Rate-limit (429) is raised by slowapi before this runs.
    """
    from fastapi.concurrency import run_in_threadpool
    from ai.classifier import analyze_civic_photo_bytes

    raw = await photo.read()
    if not raw:
        raise HTTPException(status_code=400, detail="No file provided")
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Photo too large. Maximum size is 5 MB.")

    try:
        clean = await run_in_threadpool(process_photo, raw)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not read image: {e}")

    result = await run_in_threadpool(analyze_civic_photo_bytes, clean)
    # ai_status, category, subcategory, description, confidence are all set
    # by analyze_civic_photo_bytes â€” pass through unchanged.
    return result


@router.post("", response_model=ReportOut, status_code=201)
@user_limiter.limit("3/minute")
@user_limiter.limit("15/day")
async def create_report(
    request: Request,
    title: str = Form(...),
    latitude: float = Form(...),
    longitude: float = Form(...),
    severity: str = Form(...),  # v2 (minor/serious/dangerous) or legacy (low/medium/high)
    description: Optional[str] = Form(None),
    address: Optional[str] = Form(None),
    photo: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from fastapi.concurrency import run_in_threadpool

    severity = severity.strip().lower()
    if severity not in SEVERITY_ALLOWED:
        raise HTTPException(
            status_code=400,
            detail=f"severity must be one of: minor, serious, dangerous, low, medium, high.",
        )

    photo_url     = None
    ai_damage     = None
    ai_confidence = None
    final_severity = severity

    if photo and photo.filename:
        # â”€â”€ Validate content type and size before doing any work â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
        MAX_BYTES = 5 * 1024 * 1024  # 5 MB

        raw = await photo.read()
        if len(raw) > MAX_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"Photo too large. Maximum size is 5 MB (got {len(raw) // 1024} KB).",
            )
        # Detect MIME from content-type header; fall back to extension
        declared_ct = (photo.content_type or "").lower().split(";")[0].strip()
        if declared_ct not in ALLOWED_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type '{declared_ct}'. Allowed: JPEG, PNG, WEBP.",
            )

        # â”€â”€ Process: orient, strip EXIF, resize to â‰¤1600px, clean JPEG â”€â”€
        # process_photo() raises HTTP 400 if the bytes are not a valid image.
        photo_bytes = process_photo(raw)

        # â”€â”€ Upload to Supabase (sync) via threadpool â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        try:
            photo_url = await run_in_threadpool(upload_photo, photo_bytes, "image/jpeg")
        except Exception as e:
            print(f"[Storage] Upload failed: {e}")
            raise HTTPException(
                status_code=502,
                detail="Photo upload failed. Please try again or submit without a photo.",
            )

        # â”€â”€ Run AI classifier on the same processed bytes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        try:
            os.environ["GEMINI_API_KEY"] = settings.GEMINI_API_KEY
            from ai.classifier import analyze_road_image_bytes
            result = analyze_road_image_bytes(photo_bytes)
            ai_damage     = result["damage_type"]
            ai_confidence = result["confidence"]

            if severity in ('medium', 'serious') and ai_confidence >= 0.5:
                suggested = result["severity_suggestion"]
                if suggested in SEVERITY_ALLOWED:
                    # The AI suggests legacy values; keep the caller's vocabulary.
                    if severity == 'serious':
                        final_severity = _LEGACY_TO_V2.get(suggested, suggested)
                    else:
                        final_severity = suggested
        except Exception as e:
            print(f"[AI] Classifier error (non-fatal): {e}")

    report = Report(
        title=title,
        description=description,
        latitude=latitude,
        longitude=longitude,
        address=address,
        severity=final_severity,
        photo_url=photo_url,
        damage_type=ai_damage,
        ai_confidence=ai_confidence,
        reporter_id=current_user.id,
    )
    # Ensure new legacy reports always have category/subcategory set
    if ai_damage:
        _cat_pair = LEGACY_TYPE_MAP.get(ai_damage)
        if _cat_pair:
            report.category    = _cat_pair[0]
            report.subcategory = _cat_pair[1]
    if not report.category:
        report.category    = 'roads'
        report.subcategory = 'other'
    db.add(report)
    db.commit()
    db.refresh(report)

    # â”€â”€ Reverse geocode (non-blocking: failure never prevents save) â”€â”€â”€â”€â”€â”€â”€
    try:
        from core.geocode import reverse_geocode
        area_en, area_ne = await run_in_threadpool(reverse_geocode, latitude, longitude)
        if area_en or area_ne:
            report.area_name    = area_en
            report.area_name_ne = area_ne
            db.commit()
            db.refresh(report)
    except Exception as geo_err:
        print(f"[Geocode] Post-save geocode failed (non-fatal): {geo_err}")

    return report


@router.post("/{report_id}/upvote", response_model=ReportOut)
@user_limiter.limit("60/minute")
def upvote_report(
    request: Request,
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    # Anonymous or hidden reports are invisible to the public â€” 404 like the
    # detail endpoint so the report cannot be confirmed or surfaced that way.
    if (report.is_anonymous or _is_hidden(report)) and not is_privileged(current_user, report):
        raise HTTPException(status_code=404, detail="Report not found")
    if report.reporter_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot upvote your own report")
    existing = db.query(Upvote).filter(Upvote.user_id==current_user.id, Upvote.report_id==report_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Already upvoted")
    db.add(Upvote(user_id=current_user.id, report_id=report_id))
    report.upvotes += 1
    milestones = {5, 10, 25, 50}
    if report.upvotes in milestones:
        loc = report.address or f"{report.latitude:.4f}, {report.longitude:.4f}"
        create_notification(db, report.reporter_id, report.id, "upvote_milestone",
            f"ðŸ‘ {report.upvotes} people confirmed your report on {loc}!")
    db.commit()
    db.refresh(report)
    # Serialized with privacy rules â€” never leak the reporter's phone or
    # exact location to a public viewer.
    # After upvoting, the current user has upvoted this report.
    upvoted_ids = {report.id}
    count_row = (
        db.query(_sql_func.count(Comment.id))
        .filter(Comment.report_id == report.id)
        .filter(sql_comment_visible())
        .scalar()
    )
    comment_counts = {report.id: count_row or 0}
    return serialize_report(report, current_user, upvoted_ids, comment_counts)


@router.patch("/{report_id}", response_model=ReportOut)
def update_report(
    report_id: int,
    updates: ReportUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    if updates.severity is not None and updates.severity not in SEVERITY_ALLOWED:
        raise HTTPException(
            status_code=400,
            detail=f"severity must be one of: minor, serious, dangerous, low, medium, high.",
        )
    for field, value in updates.model_dump(exclude_none=True).items():
        setattr(report, field, value)
    db.commit()
    db.refresh(report)
    return serialize_report(report, admin)


@router.post("/v2", response_model=ReportV2Out, status_code=201)
@user_limiter.limit("3/minute")
@user_limiter.limit("15/day")
async def create_report_v2(
    request: Request,
    photo: UploadFile = File(...),
    photo_2: Optional[UploadFile] = File(None),
    photo_3: Optional[UploadFile] = File(None),
    category: str = Form(...),
    subcategory: str = Form(...),
    severity: str = Form(...),
    description: Optional[str] = Form(None),
    affected: Optional[str] = Form(None),
    lat: float = Form(...),
    lng: float = Form(...),
    accuracy: Optional[float] = Form(None),
    area_name: Optional[str] = Form(None),
    area_name_ne: Optional[str] = Form(None),
    landmark: Optional[str] = Form(None),
    is_anonymous: Optional[str] = Form("false"),
    ai_category: Optional[str] = Form(None),
    ai_subcategory: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Report wizard (v2) step 4 â€” final submit. No Gemini call; validation + upload only."""
    from fastapi.concurrency import run_in_threadpool

    # â”€â”€ Validate category / subcategory â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if category not in CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Unknown category '{category}'.")
    if subcategory not in CATEGORIES[category]['subtypes']:
        raise HTTPException(status_code=400, detail=f"Unknown subcategory '{subcategory}' for category '{category}'.")

    # â”€â”€ Validate severity â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if severity not in ('minor', 'serious', 'dangerous'):
        raise HTTPException(status_code=400, detail="severity must be 'minor', 'serious', or 'dangerous'.")

    # â”€â”€ Validate affected â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    affected_list = []
    if affected:
        try:
            affected_list = json.loads(affected)
        except (json.JSONDecodeError, ValueError):
            raise HTTPException(status_code=400, detail="affected must be a valid JSON array.")
        invalid = [k for k in affected_list if k not in AFFECTED_ALLOWED]
        if invalid:
            raise HTTPException(status_code=400, detail=f"Invalid affected keys: {invalid}. Allowed: {sorted(AFFECTED_ALLOWED)}")

    # â”€â”€ Validate lat/lng range â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if not (-90 <= lat <= 90):
        raise HTTPException(status_code=400, detail="lat must be between -90 and 90.")
    if not (-180 <= lng <= 180):
        raise HTTPException(status_code=400, detail="lng must be between -180 and 180.")

    # â”€â”€ Validate description / landmark lengths â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if description and len(description) > 500:
        raise HTTPException(status_code=400, detail="description must be 500 characters or fewer.")
    if landmark and len(landmark) > 120:
        raise HTTPException(status_code=400, detail="landmark must be 120 characters or fewer.")

    # â”€â”€ Collect photos â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
    MAX_BYTES = 5 * 1024 * 1024

    raw_photos = [p for p in [photo, photo_2, photo_3] if p is not None and p.filename]
    if len(raw_photos) < 1:
        raise HTTPException(status_code=400, detail="At least one photo is required.")
    if len(raw_photos) > 3:
        raise HTTPException(status_code=400, detail="A maximum of 3 photos is allowed.")

    # Read and validate each photo
    photo_bytes_list = []
    for p in raw_photos:
        raw = await p.read()
        if len(raw) > MAX_BYTES:
            raise HTTPException(status_code=400, detail=f"Photo too large. Maximum size is 5 MB (got {len(raw) // 1024} KB).")
        declared_ct = (p.content_type or "").lower().split(";")[0].strip()
        if declared_ct not in ALLOWED_TYPES:
            raise HTTPException(status_code=400, detail=f"Unsupported file type '{declared_ct}'. Allowed: JPEG, PNG, WEBP.")
        photo_bytes_list.append(raw)

    # â”€â”€ Process and upload all photos (atomic) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    uploaded_urls = []
    for raw_bytes in photo_bytes_list:
        try:
            clean = await run_in_threadpool(process_photo, raw_bytes)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Could not process photo: {e}")
        try:
            url = await run_in_threadpool(upload_photo, clean, "image/jpeg")
            uploaded_urls.append(url)
        except Exception as e:
            # Rollback: delete already-uploaded photos
            for already_url in uploaded_urls:
                try:
                    delete_photo(already_url)
                except Exception:
                    pass
            raise HTTPException(status_code=502, detail="Photo upload failed. Please try again.")

    photo_url_main = uploaded_urls[0]
    extra_photo_urls_val = json.dumps(uploaded_urls[1:]) if len(uploaded_urls) > 1 else None

    # â”€â”€ Derive damage_type for backward compat â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    damage_type = _REVERSE_LEGACY_MAP.get((category, subcategory))
    if damage_type is None:
        damage_type = category

    # â”€â”€ Reverse geocode fallback â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    resolved_area_name = area_name if area_name and area_name.strip() else None
    resolved_area_name_ne = area_name_ne if area_name_ne and area_name_ne.strip() else None
    if not resolved_area_name:
        try:
            from core.geocode import reverse_geocode
            geo_en, geo_ne = await run_in_threadpool(reverse_geocode, lat, lng)
            resolved_area_name = geo_en
            resolved_area_name_ne = geo_ne
        except Exception as geo_err:
            print(f"[Geocode] Reverse geocode failed (non-fatal): {geo_err}")

    # â”€â”€ Build title â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    cat_label = CATEGORIES[category]['label']
    sub_label = subcategory.replace('_', ' ').title()
    title = f"{cat_label}: {sub_label}"

    # â”€â”€ Map v2 severity to storage value â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    # Keep as plain string; column is String(20)
    # 'minor'/'serious'/'dangerous' stored directly for new reports
    severity_stored = severity

    # â”€â”€ Build report row â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    report = Report(
        title=title,
        description=description,
        latitude=lat,
        longitude=lng,
        address=None,
        area_name=resolved_area_name,
        area_name_ne=resolved_area_name_ne,
        severity=severity_stored,
        status=StatusEnum.pending,
        damage_type=damage_type,
        photo_url=photo_url_main,
        after_photo_url=None,
        upvotes=0,
        ai_confidence=None,
        category=category,
        subcategory=subcategory,
        affected=json.dumps(affected_list) if affected_list else None,
        reporter_id=current_user.id,
        is_anonymous=(is_anonymous or "false").lower() == "true",
        landmark=landmark[:120] if landmark else None,
        extra_photo_urls=extra_photo_urls_val,
        ai_category=ai_category,
        ai_subcategory=ai_subcategory,
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    # â”€â”€ Notify the reporter â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    try:
        create_notification(db, current_user.id, report.id, "report_submitted",
                            "âœ… Your report was submitted successfully.")
        db.commit()
    except Exception as notif_err:
        print(f"[Notification] Post-save notification failed (non-fatal): {notif_err}")

    return {
        "id": report.id,
        "title": report.title,
        "area_name": report.area_name,
        "area_name_ne": report.area_name_ne,
        "severity": report.severity,
        "status": report.status.value if hasattr(report.status, 'value') else str(report.status),
        "photo_url": report.photo_url,
        "is_anonymous": report.is_anonymous,
        "created_at": report.created_at,
    }


@router.delete("/{report_id}", status_code=200)
def delete_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from models.comment import Comment
    from models.notification import Notification

    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")

    # Ownership check
    if not current_user.is_admin and report.reporter_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only delete your own reports")

    # Fixed reports are locked unless admin
    if report.status == "fixed" and not current_user.is_admin:
        raise HTTPException(status_code=400, detail="Fixed reports cannot be deleted")

    # Stash photo URLs before deleting the row
    photo_url       = report.photo_url
    after_photo_url = report.after_photo_url
    extra_photo_urls_raw = report.extra_photo_urls

    # â”€â”€ C2: Flag cleanup BEFORE deleting the report â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    from models.flag import Flag
    # Delete flags on comments of this report
    comment_ids_for_flags = [
        c.id for c in db.query(Comment.id).filter(Comment.report_id == report_id).all()
    ]
    if comment_ids_for_flags:
        db.query(Flag).filter(
            Flag.target_type == "comment",
            Flag.target_id.in_(comment_ids_for_flags),
        ).delete(synchronize_session=False)
    # Delete flags on this report itself
    db.query(Flag).filter(
        Flag.target_type == "report",
        Flag.target_id == report_id,
    ).delete(synchronize_session=False)

    # Manually remove related rows that don't cascade via SQLAlchemy
    db.query(Upvote).filter(Upvote.report_id == report_id).delete()
    db.query(Comment).filter(Comment.report_id == report_id).delete()
    db.query(Notification).filter(Notification.report_id == report_id).delete()

    db.delete(report)
    db.commit()

    # Delete stored photos (errors logged, never raised)
    delete_photo(photo_url)
    delete_photo(after_photo_url)
    if extra_photo_urls_raw:
        try:
            for url in json.loads(extra_photo_urls_raw):
                delete_photo(url)
        except Exception as e:
            print(f"[Storage] delete extra photos failed (non-fatal): {e}")

    return {"message": "Report deleted successfully"}
