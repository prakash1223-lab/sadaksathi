from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile, File
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone, timedelta
from collections import defaultdict

from core.database import get_db
from core.security import get_current_user, get_optional_user, hash_password, verify_password
from core.limiter import user_limiter
from core.photo import process_avatar
from core.storage import upload_photo, delete_photo
from models.user import User
from models.report import Report, StatusEnum
from models.post import Post
from models.suggestion import Suggestion
from models.suggestion_vote import SuggestionVote

router = APIRouter(prefix="/users", tags=["users"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class UserOut(BaseModel):
    id: int
    name: str
    phone: str
    email: Optional[str]
    is_admin: bool
    joined_date: Optional[str]
    avatar_initials: str
    avatar_url: Optional[str] = None
    public_id: Optional[str] = None
    class Config:
        from_attributes = True


class Stats(BaseModel):
    total_reports: int
    pending: int
    in_progress: int
    fixed: int
    total_upvotes_received: int
    reports_this_month: int
    impact_score: int


class MonthlyPoint(BaseModel):
    month: str   # "Jan", "Feb", …
    count: int


class ReporterOut(BaseModel):
    id: int
    name: str
    phone: str
    avatar_url: Optional[str] = None
    public_id: Optional[str] = None
    class Config:
        from_attributes = True


class ReportOut(BaseModel):
    id: int
    title: str
    description: Optional[str]
    latitude: float
    longitude: float
    address: Optional[str]
    severity: str  # str not SeverityEnum: v2 reports store 'minor'/'serious'/'dangerous'
    status: StatusEnum
    damage_type: Optional[str]
    photo_url: Optional[str]
    upvotes: int
    reporter_id: int
    reporter: ReporterOut
    created_at: datetime
    updated_at: datetime
    class Config:
        from_attributes = True


class ProfileReportOut(BaseModel):
    """ReportOut extended with owner-only fields returned by GET /users/profile."""
    id: int
    title: str
    description: Optional[str]
    latitude: float
    longitude: float
    address: Optional[str]
    severity: str          # str not SeverityEnum: v2 reports use 'minor'/'serious'/'dangerous'
    status: StatusEnum
    damage_type: Optional[str]
    photo_url: Optional[str]
    upvotes: int
    reporter_id: int
    reporter: ReporterOut
    created_at: datetime
    updated_at: datetime
    # Owner-only extra fields
    category: Optional[str]
    area_name: Optional[str]
    area_name_ne: Optional[str]
    is_anonymous: Optional[bool]
    is_hidden: Optional[bool] = False
    class Config:
        from_attributes = True


class ProfileResponse(BaseModel):
    user: UserOut
    stats: Stats
    reports: List[ProfileReportOut]
    monthly_data: List[MonthlyPoint]
    streak: int          # consecutive days with at least 1 report up to today
    rank: Optional[int]  # city rank by impact score (None if not eligible)


class LeaderboardEntry(BaseModel):
    rank: int
    user_id: int = 0   # always 0 in responses — real user ids are never public
    name: str
    avatar_initials: str
    avatar_url: Optional[str] = None
    public_id: Optional[str] = None
    total_reports: int
    fixed: int
    impact_score: int


class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str
    confirm_password: str


# ── Helpers ───────────────────────────────────────────────────────────────────

def get_initials(name: str) -> str:
    parts = name.strip().split()
    if len(parts) >= 2:
        return (parts[0][0] + parts[-1][0]).upper()
    return name[:2].upper() if len(name) >= 2 else name.upper()


def compute_stats(reports: list) -> Stats:
    total       = len(reports)
    pending     = sum(1 for r in reports if r.status == StatusEnum.pending)
    in_progress = sum(1 for r in reports if r.status == StatusEnum.in_progress)
    fixed       = sum(1 for r in reports if r.status == StatusEnum.fixed)
    upvotes     = sum(r.upvotes for r in reports)
    now         = datetime.now(timezone.utc)
    this_month  = sum(
        1 for r in reports
        if r.created_at.year == now.year and r.created_at.month == now.month
    )
    impact = (fixed * 20) + (upvotes * 2) + (total * 5)
    return Stats(
        total_reports=total, pending=pending, in_progress=in_progress,
        fixed=fixed, total_upvotes_received=upvotes,
        reports_this_month=this_month, impact_score=impact,
    )


def compute_monthly(reports: list) -> List[MonthlyPoint]:
    """Last 6 calendar months including current month."""
    now   = datetime.now(timezone.utc)
    buckets: dict[tuple, int] = {}
    for i in range(5, -1, -1):
        # go back i months
        month = now.month - i
        year  = now.year
        while month <= 0:
            month += 12
            year  -= 1
        buckets[(year, month)] = 0

    for r in reports:
        key = (r.created_at.year, r.created_at.month)
        if key in buckets:
            buckets[key] += 1

    MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    return [
        MonthlyPoint(month=MONTH_NAMES[m - 1], count=cnt)
        for (_, m), cnt in buckets.items()
    ]


def compute_streak(reports: list) -> int:
    """Count consecutive calendar days ending today that have at least 1 report."""
    if not reports:
        return 0
    days_with_report = {r.created_at.date() for r in reports}
    streak = 0
    day = datetime.now(timezone.utc).date()
    while day in days_with_report:
        streak += 1
        day -= timedelta(days=1)
    return streak


def compute_rank(user_id: int, user_impact: int, db: Session) -> Optional[int]:
    """Rank among leaderboard-eligible users by impact score.

    Eligibility mirrors GET /users/leaderboard:
      - privacy_leaderboard is exactly True (opt-in)
      - privacy_show_name is True (or NULL)
    Anonymous reports are excluded from scoring (same as the leaderboard).
    Returns None when the requesting user is not eligible.
    """
    from core.privacy import sql_leaderboard_eligible, sql_exclude_anonymous

    eligible_users = (
        db.query(User)
        .filter(*sql_leaderboard_eligible())
        .all()
    )
    # Check if the user themselves are eligible
    eligible_ids = {u.id for u in eligible_users}
    if user_id not in eligible_ids:
        return None

    scores = []
    for u in eligible_users:
        reports = db.query(Report).filter(
            Report.reporter_id == u.id,
            sql_exclude_anonymous(),
        ).all()
        s = compute_stats(reports)
        scores.append((u.id, s.impact_score))
    scores.sort(key=lambda x: x[1], reverse=True)
    for i, (uid, _) in enumerate(scores, start=1):
        if uid == user_id:
            return i
    return None


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/profile", response_model=ProfileResponse)
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from core.privacy import generate_public_id

    # Lazily assign a public_id for users who registered before it was added.
    if not current_user.public_id:
        current_user.public_id = generate_public_id(db)
        db.commit()
        db.refresh(current_user)

    reports = (
        db.query(Report)
        .filter(Report.reporter_id == current_user.id)
        .order_by(Report.created_at.desc())
        .all()
    )
    stats        = compute_stats(reports)
    monthly_data = compute_monthly(reports)
    streak       = compute_streak(reports)
    rank         = compute_rank(current_user.id, stats.impact_score, db)
    joined       = current_user.created_at.strftime("%Y-%m-%d") if current_user.created_at else None

    return ProfileResponse(
        user=UserOut(
            id=current_user.id, name=current_user.name, phone=current_user.phone,
            email=current_user.email, is_admin=current_user.is_admin,
            joined_date=joined, avatar_initials=get_initials(current_user.name),
            avatar_url=current_user.avatar_url,
            public_id=current_user.public_id or None,
        ),
        stats=stats,
        reports=reports,
        monthly_data=monthly_data,
        streak=streak,
        rank=rank,
    )


@router.get("/leaderboard", response_model=List[LeaderboardEntry])
def get_leaderboard(db: Session = Depends(get_db)):
    """Top 10 reporters by impact score.

    Only users who opted into the leaderboard (privacy_leaderboard) AND show
    their name (privacy_show_name) appear; anonymous reports are excluded
    from scoring; user ids are never exposed.
    """
    from core.privacy import author_label, avatar_url_for, public_id_for, sql_leaderboard_eligible, sql_exclude_anonymous

    eligible_users = (
        db.query(User)
        .filter(*sql_leaderboard_eligible())
        .all()
    )
    entries = []
    for u in eligible_users:
        # Exclude anonymous reports from public leaderboard impact score
        reports = db.query(Report).filter(
            Report.reporter_id == u.id,
            sql_exclude_anonymous(),
        ).all()
        s = compute_stats(reports)
        label = author_label(u, None, is_anonymous=False)
        entries.append({
            "user_id": 0,
            "name": label,
            "avatar_initials": get_initials(label),
            "avatar_url": avatar_url_for(u, None),
            "public_id": public_id_for(u, None),
            "total_reports": s.total_reports,
            "fixed": s.fixed,
            "impact_score": s.impact_score,
        })
    entries.sort(key=lambda x: x["impact_score"], reverse=True)
    return [LeaderboardEntry(rank=i + 1, **e) for i, e in enumerate(entries[:10])]


# ── Public profile schemas ────────────────────────────────────────────────────

class PublicProfileStats(BaseModel):
    reports_posted: int
    reports_fixed: int
    helpful_votes: int


class PublicProfileCounts(BaseModel):
    reports: int
    posts: int
    suggestions: int


class PublicProfileResponse(BaseModel):
    private: bool
    public_id: Optional[str] = None
    name: Optional[str] = None
    avatar_url: Optional[str] = None
    avatar_initials: Optional[str] = None
    joined: Optional[str] = None
    is_self: Optional[bool] = None
    stats: Optional[PublicProfileStats] = None
    counts: Optional[PublicProfileCounts] = None


class PublicReportItem(BaseModel):
    id: int
    category: Optional[str]
    area_name: Optional[str]
    status: StatusEnum
    created_at: datetime
    photo_url: Optional[str]


class PublicPostItem(BaseModel):
    id: int
    text: str
    topic: str
    area_name: str
    created_at: datetime
    is_solved: bool


class PublicSuggestionItem(BaseModel):
    id: int
    post_id: int
    text: str
    created_at: datetime
    helpful_count: int
    post_text: str


class PublicListResponse(BaseModel):
    items: list
    total: int


class PublicReportListResponse(BaseModel):
    items: List[PublicReportItem]
    total: int


class PublicPostListResponse(BaseModel):
    items: List[PublicPostItem]
    total: int


class PublicSuggestionListResponse(BaseModel):
    items: List[PublicSuggestionItem]
    total: int


# ── Public profile helpers ────────────────────────────────────────────────────

def _resolve_public_user(public_id: str, db: Session):
    """Look up a user by public_id; raise 404 if not found."""
    user = db.query(User).filter(User.public_id == public_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Profile not found")
    return user


def _check_visibility(user: User, viewer, db: Session):
    """Return True if the profile is visible (or owner viewing themselves).

    Raises nothing — callers decide what to return when private.
    """
    from core.privacy import public_profile_visible
    if viewer is not None and viewer.id == user.id:
        return True
    return public_profile_visible(user)


# ── Public profile endpoints ──────────────────────────────────────────────────

@router.get("/public/{public_id}", response_model=PublicProfileResponse,
            response_model_exclude_none=True)
def get_public_profile(
    public_id: str,
    viewer: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    from core.privacy import (
        public_profile_visible, author_label, avatar_url_for, sql_exclude_anonymous,
        sql_post_visible, sql_suggestion_visible,
    )
    from sqlalchemy import func, or_

    user = _resolve_public_user(public_id, db)
    is_self = viewer is not None and viewer.id == user.id
    visible = is_self or public_profile_visible(user)

    if not visible:
        return PublicProfileResponse(private=True)

    # ── stats ──────────────────────────────────────────────────────────────────
    # reports_posted: non-anonymous, non-hidden reports by this user
    reports_posted_q = (
        db.query(Report)
        .filter(Report.reporter_id == user.id, sql_exclude_anonymous())
    )
    reports_posted = reports_posted_q.count()
    reports_fixed = (
        db.query(Report)
        .filter(
            Report.reporter_id == user.id,
            sql_exclude_anonymous(),
            Report.status == StatusEnum.fixed,
        )
        .count()
    )

    # helpful_votes: votes on this user's visible top-level suggestions,
    # excluding votes cast by the user themselves.
    visible_sugg_expr = sql_suggestion_visible(None)
    sugg_q = (
        db.query(Suggestion.id)
        .filter(
            Suggestion.user_id == user.id,
            Suggestion.parent_id.is_(None),
        )
    )
    if visible_sugg_expr is not None:
        sugg_q = sugg_q.filter(visible_sugg_expr)
    visible_sugg_ids = [row[0] for row in sugg_q.all()]

    helpful_votes = 0
    if visible_sugg_ids:
        helpful_votes = (
            db.query(SuggestionVote)
            .filter(
                SuggestionVote.suggestion_id.in_(visible_sugg_ids),
                SuggestionVote.user_id != user.id,
            )
            .count()
        )

    # counts.posts: visible posts by this user
    post_vis_expr = sql_post_visible(None)
    posts_q = db.query(Post).filter(Post.user_id == user.id)
    if post_vis_expr is not None:
        posts_q = posts_q.filter(post_vis_expr)
    posts_count = posts_q.count()

    # counts.suggestions: visible top-level suggestions on visible posts
    visible_post_ids_q = db.query(Post.id).filter(Post.user_id != user.id)
    if post_vis_expr is not None:
        visible_post_ids_q = visible_post_ids_q.filter(post_vis_expr)
    # Actually we need suggestions on ANY visible post (not just other users')
    all_visible_post_ids_q = db.query(Post.id)
    if post_vis_expr is not None:
        all_visible_post_ids_q = all_visible_post_ids_q.filter(post_vis_expr)
    all_visible_post_ids = [row[0] for row in all_visible_post_ids_q.all()]

    sugg_count_q = (
        db.query(Suggestion)
        .filter(
            Suggestion.user_id == user.id,
            Suggestion.parent_id.is_(None),
            Suggestion.post_id.in_(all_visible_post_ids) if all_visible_post_ids else Suggestion.post_id.is_(None),
        )
    )
    if visible_sugg_expr is not None:
        sugg_count_q = sugg_count_q.filter(visible_sugg_expr)
    sugg_count = sugg_count_q.count()

    # ── profile fields ─────────────────────────────────────────────────────────
    name = author_label(user, viewer, is_anonymous=False)
    av_url = avatar_url_for(user, viewer)
    av_initials = get_initials(name)
    joined = user.created_at.strftime("%Y-%m") if user.created_at else None

    return PublicProfileResponse(
        private=False,
        public_id=user.public_id,
        name=name,
        avatar_url=av_url,
        avatar_initials=av_initials,
        joined=joined,
        is_self=is_self,
        stats=PublicProfileStats(
            reports_posted=reports_posted,
            reports_fixed=reports_fixed,
            helpful_votes=helpful_votes,
        ),
        counts=PublicProfileCounts(
            reports=reports_posted,
            posts=posts_count,
            suggestions=sugg_count,
        ),
    )


@router.get("/public/{public_id}/reports", response_model=PublicReportListResponse)
def get_public_profile_reports(
    public_id: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=50),
    viewer: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    from core.privacy import public_profile_visible, sql_exclude_anonymous

    user = _resolve_public_user(public_id, db)
    is_self = viewer is not None and viewer.id == user.id
    if not is_self and not public_profile_visible(user):
        return PublicReportListResponse(items=[], total=0)

    base_q = (
        db.query(Report)
        .filter(Report.reporter_id == user.id, sql_exclude_anonymous())
    )
    total = base_q.count()
    rows = base_q.order_by(Report.created_at.desc()).offset(offset).limit(limit).all()
    items = [
        PublicReportItem(
            id=r.id,
            category=r.category,
            area_name=r.area_name,
            status=r.status,
            created_at=r.created_at,
            photo_url=r.photo_url,
        )
        for r in rows
    ]
    return PublicReportListResponse(items=items, total=total)


@router.get("/public/{public_id}/posts", response_model=PublicPostListResponse)
def get_public_profile_posts(
    public_id: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=50),
    viewer: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    from core.privacy import public_profile_visible, sql_post_visible

    user = _resolve_public_user(public_id, db)
    is_self = viewer is not None and viewer.id == user.id
    if not is_self and not public_profile_visible(user):
        return PublicPostListResponse(items=[], total=0)

    post_vis_expr = sql_post_visible(None)
    base_q = db.query(Post).filter(Post.user_id == user.id)
    if post_vis_expr is not None:
        base_q = base_q.filter(post_vis_expr)
    total = base_q.count()
    rows = base_q.order_by(Post.created_at.desc()).offset(offset).limit(limit).all()
    items = [
        PublicPostItem(
            id=p.id,
            text=p.text[:140],
            topic=p.topic,
            area_name=p.area_name,
            created_at=p.created_at,
            is_solved=bool(p.is_solved),
        )
        for p in rows
    ]
    return PublicPostListResponse(items=items, total=total)


@router.get("/public/{public_id}/suggestions", response_model=PublicSuggestionListResponse)
def get_public_profile_suggestions(
    public_id: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=50),
    viewer: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    from core.privacy import public_profile_visible, sql_post_visible, sql_suggestion_visible

    user = _resolve_public_user(public_id, db)
    is_self = viewer is not None and viewer.id == user.id
    if not is_self and not public_profile_visible(user):
        return PublicSuggestionListResponse(items=[], total=0)

    # Visible posts (all users)
    post_vis_expr = sql_post_visible(None)
    vis_posts_q = db.query(Post.id)
    if post_vis_expr is not None:
        vis_posts_q = vis_posts_q.filter(post_vis_expr)
    vis_post_ids = [row[0] for row in vis_posts_q.all()]

    sugg_vis_expr = sql_suggestion_visible(None)
    if vis_post_ids:
        base_q = (
            db.query(Suggestion)
            .filter(
                Suggestion.user_id == user.id,
                Suggestion.parent_id.is_(None),
                Suggestion.post_id.in_(vis_post_ids),
            )
        )
    else:
        # No visible posts → no suggestions
        return PublicSuggestionListResponse(items=[], total=0)
    if sugg_vis_expr is not None:
        base_q = base_q.filter(sugg_vis_expr)

    total = base_q.count()
    rows = base_q.order_by(Suggestion.created_at.desc()).offset(offset).limit(limit).all()

    # Fetch helpful counts and post texts
    items = []
    for s in rows:
        helpful_count = (
            db.query(SuggestionVote)
            .filter(SuggestionVote.suggestion_id == s.id)
            .count()
        )
        post = db.query(Post).filter(Post.id == s.post_id).first()
        post_text = (post.text[:80] if post else "")
        items.append(
            PublicSuggestionItem(
                id=s.id,
                post_id=s.post_id,
                text=s.text,
                created_at=s.created_at,
                helpful_count=helpful_count,
                post_text=post_text,
            )
        )
    return PublicSuggestionListResponse(items=items, total=total)


@router.patch("/profile", response_model=UserOut)
def update_profile(
    req: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.name is not None:
        name = req.name.strip()
        if len(name) < 2:
            raise HTTPException(status_code=400, detail="Name must be at least 2 characters")
        current_user.name = name
    if req.email is not None:
        current_user.email = req.email.strip() or None
    db.commit()
    db.refresh(current_user)
    return UserOut(
        id=current_user.id, name=current_user.name, phone=current_user.phone,
        email=current_user.email, is_admin=current_user.is_admin,
        joined_date=current_user.created_at.strftime("%Y-%m-%d") if current_user.created_at else None,
        avatar_initials=get_initials(current_user.name),
        avatar_url=current_user.avatar_url,
    )


@router.patch("/change-password")
def change_password(
    req: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(req.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if len(req.new_password) < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters")
    if req.new_password != req.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match")
    current_user.hashed_password = hash_password(req.new_password)
    db.commit()
    return {"message": "Password updated successfully"}


class DeleteAccountRequest(BaseModel):
    password: Optional[str] = None
    confirm: Optional[str] = None


# ── Avatar endpoints ──────────────────────────────────────────────────────────

ALLOWED_AVATAR_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_AVATAR_BYTES = 5 * 1024 * 1024  # 5 MB


@router.post("/avatar")
@user_limiter.limit("5/hour")
def upload_avatar(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Validate content type
    if file.content_type not in ALLOWED_AVATAR_TYPES:
        raise HTTPException(status_code=400, detail="Only JPG, PNG or WebP photos are allowed")

    # Read bytes
    raw = file.file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(raw) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=400, detail="Photo is too large (max 5 MB)")

    # Process (raises HTTP 400 for unreadable images)
    processed = process_avatar(raw)

    # Upload
    try:
        new_url = upload_photo(processed, "image/jpeg", folder="avatars")
    except Exception as e:
        print(f"[Avatar] upload failed: {e}")
        raise HTTPException(status_code=500, detail="Could not save photo")

    # Persist new URL first, then delete old one
    old_url = current_user.avatar_url
    current_user.avatar_url = new_url
    db.commit()

    if old_url:
        try:
            delete_photo(old_url)
        except Exception as e:
            print(f"[Avatar] delete old avatar failed (non-fatal): {e}")

    return {"avatar_url": new_url}


@router.delete("/avatar")
@user_limiter.limit("20/hour")
def delete_avatar(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    old_url = current_user.avatar_url
    if old_url:
        current_user.avatar_url = None
        db.commit()
        try:
            delete_photo(old_url)
        except Exception as e:
            print(f"[Avatar] delete avatar failed (non-fatal): {e}")

    return {"avatar_url": None}



@router.delete("/account", status_code=200)
@user_limiter.limit("3/hour")
def delete_account(
    request: Request,
    req: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Permanently delete the current user's account and all their data.
    
    - Password-based accounts: require password verification.
    - Passwordless accounts (OAuth, etc.): require confirm="DELETE".
    """
    # Determine if this is a password-based or passwordless account
    has_password = current_user.hashed_password and len(current_user.hashed_password.strip()) > 0

    if has_password:
        # Password-based account: require password
        if not req.password:
            raise HTTPException(status_code=400, detail="Password required")
        if not verify_password(req.password, current_user.hashed_password):
            raise HTTPException(status_code=400, detail="Incorrect password")
    else:
        # Passwordless account: require confirm="DELETE"
        if req.confirm != "DELETE":
            raise HTTPException(status_code=400, detail='Type "DELETE" to confirm')

    from models.report import Report
    from models.upvote import Upvote
    from models.notification import Notification
    from models.flag import Flag
    from models.comment import Comment
    from models.review import Review
    from models.sos_contact import CustomSosContact
    from models.post import Post
    from models.suggestion import Suggestion
    from models.suggestion_vote import SuggestionVote
    import json as _json

    # ── New tables: votes, suggestions, posts ─────────────────────────────────

    # 1. Delete votes the user made on others' suggestions.
    db.query(SuggestionVote).filter(SuggestionVote.user_id == current_user.id).delete(
        synchronize_session=False
    )

    # 2. Delete the user's own suggestions on other people's posts.
    own_suggestion_ids = [
        row[0] for row in db.query(Suggestion.id).filter(
            Suggestion.user_id == current_user.id
        ).all()
    ]

    # Also delete replies to this user's top-level suggestions (replies authored by others)
    top_level_own_ids = [
        row[0] for row in db.query(Suggestion.id).filter(
            Suggestion.user_id == current_user.id,
            Suggestion.parent_id.is_(None),
        ).all()
    ]
    if top_level_own_ids:
        reply_ids_on_own = [
            row[0] for row in db.query(Suggestion.id).filter(
                Suggestion.parent_id.in_(top_level_own_ids),
                Suggestion.user_id != current_user.id,
            ).all()
        ]
        if reply_ids_on_own:
            db.query(SuggestionVote).filter(
                SuggestionVote.suggestion_id.in_(reply_ids_on_own)
            ).delete(synchronize_session=False)
            db.query(Flag).filter(
                Flag.target_type == 'suggestion',
                Flag.target_id.in_(reply_ids_on_own),
            ).delete(synchronize_session=False)
            db.query(Suggestion).filter(
                Suggestion.id.in_(reply_ids_on_own)
            ).delete(synchronize_session=False)

    if own_suggestion_ids:
        # Votes on those suggestions
        db.query(SuggestionVote).filter(
            SuggestionVote.suggestion_id.in_(own_suggestion_ids)
        ).delete(synchronize_session=False)
        # Flags pointing at those suggestions
        db.query(Flag).filter(
            Flag.target_type == "suggestion",
            Flag.target_id.in_(own_suggestion_ids),
        ).delete(synchronize_session=False)
        # Clear best_suggestion_id on any post that pointed to one of these
        for sid in own_suggestion_ids:
            db.query(Post).filter(Post.best_suggestion_id == sid).update(
                {Post.best_suggestion_id: None}, synchronize_session=False
            )
        db.query(Suggestion).filter(
            Suggestion.id.in_(own_suggestion_ids)
        ).delete(synchronize_session=False)

    # 3. Delete the user's own posts (and all children of those posts).
    own_posts = db.query(Post).filter(Post.user_id == current_user.id).all()
    post_photo_urls: list = []
    for post in own_posts:
        post_id = post.id
        # Collect photo urls before deleting.
        if post.photo_urls:
            try:
                urls = _json.loads(post.photo_urls)
                if isinstance(urls, list):
                    post_photo_urls.extend(urls)
            except Exception:
                pass

        # Other people's suggestions on this post: votes, flags, then suggestions.
        other_suggestion_ids = [
            row[0] for row in db.query(Suggestion.id).filter(
                Suggestion.post_id == post_id,
            ).all()
        ]
        if other_suggestion_ids:
            db.query(SuggestionVote).filter(
                SuggestionVote.suggestion_id.in_(other_suggestion_ids)
            ).delete(synchronize_session=False)
            db.query(Flag).filter(
                Flag.target_type == "suggestion",
                Flag.target_id.in_(other_suggestion_ids),
            ).delete(synchronize_session=False)
            db.query(Suggestion).filter(
                Suggestion.id.in_(other_suggestion_ids)
            ).delete(synchronize_session=False)

        # Flags pointing at the post itself.
        db.query(Flag).filter(
            Flag.target_type == "post",
            Flag.target_id == post_id,
        ).delete(synchronize_session=False)

        # Notifications referencing this post (all users).
        db.query(Notification).filter(
            Notification.post_id == post_id
        ).delete(synchronize_session=False)

        db.delete(post)

    # ── C1: Flag cleanup BEFORE deleting the user ─────────────────────────────
    # 1. Clear resolved_by so foreign-key references to this user are released.
    db.query(Flag).filter(Flag.resolved_by == current_user.id).update(
        {Flag.resolved_by: None}, synchronize_session=False
    )
    # 2. Delete flags this user placed.
    db.query(Flag).filter(Flag.flagger_id == current_user.id).delete(
        synchronize_session=False
    )
    # 3. Delete flags targeting this user's comments.
    comment_ids = [
        c.id for c in db.query(Comment.id).filter(Comment.user_id == current_user.id).all()
    ]
    if comment_ids:
        db.query(Flag).filter(
            Flag.target_type == "comment",
            Flag.target_id.in_(comment_ids),
        ).delete(synchronize_session=False)
    # 4. Delete flags targeting this user's reports.
    report_ids_for_flags = [
        r.id for r in db.query(Report.id).filter(Report.reporter_id == current_user.id).all()
    ]
    if report_ids_for_flags:
        db.query(Flag).filter(
            Flag.target_type == "report",
            Flag.target_id.in_(report_ids_for_flags),
        ).delete(synchronize_session=False)

    # 5. Delete flags targeting OTHER users' comments on this user's reports.
    #    Collect those comment ids BEFORE the reports are deleted.
    if report_ids_for_flags:
        other_comment_ids = [
            c.id for c in db.query(Comment.id).filter(
                Comment.report_id.in_(report_ids_for_flags),
                Comment.user_id != current_user.id,
            ).all()
        ]
        if other_comment_ids:
            db.query(Flag).filter(
                Flag.target_type == "comment",
                Flag.target_id.in_(other_comment_ids),
            ).delete(synchronize_session=False)

    # ── Now delete comments, then reports ────────────────────────────────────
    try:
        db.query(Comment).filter(Comment.user_id == current_user.id).delete()
    except Exception:
        pass  # table may not exist in older DBs

    reports = db.query(Report).filter(Report.reporter_id == current_user.id).all()
    photo_urls = []
    for r in reports:
        photo_urls.append(r.photo_url)
        photo_urls.append(r.after_photo_url)
        if r.extra_photo_urls:
            try:
                import json as _json
                photo_urls.extend(_json.loads(r.extra_photo_urls))
            except Exception:
                pass
        db.query(Upvote).filter(Upvote.report_id == r.id).delete()
        db.query(Notification).filter(Notification.report_id == r.id).delete()
        db.delete(r)

    db.query(Upvote).filter(Upvote.user_id == current_user.id).delete()
    db.query(Notification).filter(Notification.user_id == current_user.id).delete()
    # Delete this user's reviews and custom SOS contacts before deleting the user
    db.query(Review).filter(Review.user_id == current_user.id).delete(synchronize_session=False)
    db.query(CustomSosContact).filter(CustomSosContact.user_id == current_user.id).delete(synchronize_session=False)
    # Capture avatar URL before deleting the user row
    avatar_url_to_delete = current_user.avatar_url
    db.delete(current_user)
    db.commit()

    # Delete stored photos after the transaction (errors are logged, never raised)
    for url in photo_urls:
        delete_photo(url)

    # Delete avatar photo (non-fatal)
    if avatar_url_to_delete:
        try:
            delete_photo(avatar_url_to_delete)
        except Exception as e:
            print(f"[Storage] delete avatar photo failed (non-fatal): {e}")

    # Delete community post photos (collected before the commit above).
    for url in post_photo_urls:
        try:
            delete_photo(url)
        except Exception as e:
            print(f"[Storage] delete post photo failed (non-fatal): {e}")

    return {"message": "Account deleted successfully"}
