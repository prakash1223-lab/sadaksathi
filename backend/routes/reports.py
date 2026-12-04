from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
import io, os, uuid

from core.database import get_db
from core.security import get_current_user, get_current_admin
from core.config import settings
from core.notifications import create_notification
from core.storage import upload_photo, delete_photo
from core.limiter import ip_limiter, user_limiter
from models.report import Report, SeverityEnum, StatusEnum
from models.user import User

router = APIRouter(prefix="/reports", tags=["reports"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class ReporterOut(BaseModel):
    id: int
    name: str
    phone: str
    class Config:
        from_attributes = True

class ReportOut(BaseModel):
    id: int
    title: str
    description: Optional[str]
    latitude: float
    longitude: float
    address: Optional[str]
    severity: SeverityEnum
    status: StatusEnum
    damage_type: Optional[str]
    photo_url: Optional[str]
    after_photo_url: Optional[str]
    upvotes: int
    ai_confidence: Optional[float]
    reporter_id: int
    reporter: ReporterOut
    created_at: datetime
    updated_at: datetime
    class Config:
        from_attributes = True
class ReportUpdate(BaseModel):
    status: Optional[StatusEnum] = None
    damage_type: Optional[str] = None
    severity: Optional[SeverityEnum] = None


# ── Helper: prepare photo bytes ───────────────────────────────────────────────

async def _read_and_resize(photo: UploadFile) -> tuple[bytes, str]:
    """
    Read upload into memory, resize to max 800px wide, return (bytes, mime).
    No local file is written — bytes are passed directly to Supabase and AI.
    """
    from PIL import Image as PILImage

    contents = await photo.read()
    ext = (os.path.splitext(photo.filename)[1] or ".jpg").lower().lstrip(".")
    mime = {
        "jpg": "image/jpeg", "jpeg": "image/jpeg",
        "png": "image/png", "webp": "image/webp",
        "gif": "image/gif", "heic": "image/heic",
    }.get(ext, "image/jpeg")

    try:
        img = PILImage.open(io.BytesIO(contents))
        if img.mode in ("RGBA", "P"):
            img = img.convert("RGB")
        if img.width > 800:
            ratio = 800 / img.width
            img = img.resize((800, int(img.height * ratio)), PILImage.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=82)
        return buf.getvalue(), "image/jpeg"
    except Exception as e:
        print(f"[Upload] PIL resize failed (using original): {e}")
        return contents, mime


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("", response_model=List[ReportOut])
@ip_limiter.limit("120/minute")
def list_reports(
    request: Request,
    status: Optional[StatusEnum] = None,
    severity: Optional[SeverityEnum] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, le=100),
    db: Session = Depends(get_db),
):
    q = db.query(Report)
    if status:   q = q.filter(Report.status   == status)
    if severity: q = q.filter(Report.severity == severity)
    return q.order_by(Report.created_at.desc()).offset(skip).limit(limit).all()


class HeatmapPoint(BaseModel):
    lat: float
    lng: float
    intensity: float

@router.get("/heatmap", response_model=List[HeatmapPoint])
@ip_limiter.limit("120/minute")
def get_heatmap(request: Request, db: Session = Depends(get_db)):
    intensity_map = {SeverityEnum.low: 0.3, SeverityEnum.medium: 0.6, SeverityEnum.high: 1.0}
    reports = db.query(Report.latitude, Report.longitude, Report.severity).all()
    return [{"lat": r.latitude, "lng": r.longitude, "intensity": intensity_map[r.severity]} for r in reports]


@router.get("/{report_id}", response_model=ReportOut)
@ip_limiter.limit("120/minute")
def get_report(request: Request, report_id: int, db: Session = Depends(get_db)):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


@router.post("", response_model=ReportOut, status_code=201)
@user_limiter.limit("3/minute")
@user_limiter.limit("15/day")
async def create_report(
    request: Request,
    title: str = Form(...),
    latitude: float = Form(...),
    longitude: float = Form(...),
    severity: SeverityEnum = Form(...),
    description: Optional[str] = Form(None),
    address: Optional[str] = Form(None),
    photo: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from fastapi.concurrency import run_in_threadpool

    photo_url     = None
    ai_damage     = None
    ai_confidence = None
    final_severity = severity

    if photo and photo.filename:
        # ── Validate content type and size before doing any work ──────────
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

        # ── Resize in memory ──────────────────────────────────────────────
        import io as _io
        from PIL import Image as PILImage
        try:
            img = PILImage.open(_io.BytesIO(raw))
            if img.mode in ("RGBA", "P"):
                img = img.convert("RGB")
            if img.width > 800:
                ratio = 800 / img.width
                img = img.resize((800, int(img.height * ratio)), PILImage.LANCZOS)
            buf = _io.BytesIO()
            img.save(buf, format="JPEG", quality=82)
            photo_bytes, content_type = buf.getvalue(), "image/jpeg"
        except Exception as e:
            print(f"[Upload] PIL resize failed (using original): {e}")
            photo_bytes, content_type = raw, declared_ct

        # ── Upload to Supabase (sync) via threadpool ───────────────────────
        try:
            photo_url = await run_in_threadpool(upload_photo, photo_bytes, content_type)
        except Exception as e:
            print(f"[Storage] Upload failed: {e}")
            raise HTTPException(
                status_code=502,
                detail="Photo upload failed. Please try again or submit without a photo.",
            )

        # ── Run AI classifier on the same bytes ───────────────────────────
        try:
            os.environ["GEMINI_API_KEY"] = settings.GEMINI_API_KEY
            from ai.classifier import analyze_road_image_bytes
            result = analyze_road_image_bytes(photo_bytes)
            ai_damage     = result["damage_type"]
            ai_confidence = result["confidence"]

            if severity == SeverityEnum.medium and ai_confidence >= 0.5:
                suggested = result["severity_suggestion"]
                if suggested in SeverityEnum.__members__:
                    final_severity = SeverityEnum(suggested)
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
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


@router.post("/{report_id}/upvote", response_model=ReportOut)
@user_limiter.limit("60/minute")
def upvote_report(
    request: Request,
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from models.upvote import Upvote
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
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
            f"👍 {report.upvotes} people confirmed your report on {loc}!")
    db.commit()
    db.refresh(report)
    return report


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
    for field, value in updates.model_dump(exclude_none=True).items():
        setattr(report, field, value)
    db.commit()
    db.refresh(report)
    return report


@router.delete("/{report_id}", status_code=200)
def delete_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from models.upvote import Upvote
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

    # Manually remove related rows that don't cascade via SQLAlchemy
    db.query(Upvote).filter(Upvote.report_id == report_id).delete()
    db.query(Comment).filter(Comment.report_id == report_id).delete()
    db.query(Notification).filter(Notification.report_id == report_id).delete()

    db.delete(report)
    db.commit()

    # Delete stored photos (errors logged, never raised)
    delete_photo(photo_url)
    delete_photo(after_photo_url)

    return {"message": "Report deleted successfully"}
