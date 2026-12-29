"""Community posts for the Explore page.

A person writes a local problem ("community post"); neighbours reply with
suggestions and mark helpful ones; the poster picks the best suggestion and can
mark the post solved. Posts are NOT reports: no map requirement, no severity,
no status, and nothing touches the reports/comments tables.
"""

import json
import math
import sqlalchemy.exc
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func as _sql_func, or_
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.limiter import ip_limiter, user_limiter
from core.photo import process_photo
from core.wards import MUNICIPALITY_WARDS, is_valid_ward
from core.privacy import (
    author_label,
    avatar_url_for,
    public_id_for,
    filter_posts_visible,
    filter_suggestions_visible,
    post_visible_to,
    suggestion_visible_to,
)
from core.storage import delete_photo, upload_photo
from core.security import get_current_user, get_optional_user
from core.text_rules import contains_blocked_contact
from models.flag import Flag
from models.notification import Notification
from models.post import Post
from models.suggestion import Suggestion
from models.suggestion_vote import SuggestionVote
from models.user import User
# Same relative-time and avatar-initials logic the comments endpoints use.
from routes.comments import _time_ago, _initials

router = APIRouter(tags=["posts"])

#: Allowed post topics (lowercase keys).
TOPICS_ALLOWED = {"water", "garbage", "roads", "electricity", "noise", "safety", "other"}

CONTACT_BLOCKED_DETAIL = "Please do not post phone numbers, links or email addresses."


# ── Schemas ───────────────────────────────────────────────────────────────────

class AuthorOut(BaseModel):
    name: str
    avatar_initials: str
    avatar_url: Optional[str] = None
    public_id: Optional[str] = None


class TopSuggestionOut(BaseModel):
    id: int
    text: str
    author_name: str
    author_public_id: Optional[str] = None
    helpful_count: int
    is_best: bool
    is_latest: bool = False


class PostOut(BaseModel):
    id: int
    text: str
    topic: str
    area_name: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    photo_urls: List[str] = []
    created_at: datetime
    time_ago: str
    author: AuthorOut
    is_mine: bool
    is_hidden: bool = False
    is_solved: bool = False
    suggestion_count: int = 0
    top_suggestion: Optional[TopSuggestionOut] = None
    municipality: Optional[str] = None
    ward: Optional[int] = None


class PostDetailOut(PostOut):
    best_suggestion_id: Optional[int] = None


class ReplyOut(BaseModel):
    id: int
    parent_id: int
    text: str
    author_name: str
    author_public_id: Optional[str] = None
    author_avatar_url: Optional[str] = None
    is_mine: bool
    is_hidden: bool
    created_at: datetime


class SuggestionOut(BaseModel):
    id: int
    text: str
    author: AuthorOut
    created_at: datetime
    time_ago: str
    helpful_count: int = 0
    i_voted: bool = False
    is_best: bool = False
    is_mine: bool = False
    is_hidden: bool = False
    reply_count: int = 0
    replies: List[ReplyOut] = []


class SuggestionIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    parent_id: Optional[int] = None


class BestIn(BaseModel):
    suggestion_id: Optional[int] = None


class SolvedIn(BaseModel):
    solved: bool


# ── Helpers ──────────────────────────────────────────────────────────────────

def _author_out(user, viewer) -> AuthorOut:
    """Author label with the same privacy rules as comments."""
    name = author_label(user, viewer, is_anonymous=False)
    return AuthorOut(name=name, avatar_initials=_initials(name), avatar_url=avatar_url_for(user, viewer), public_id=public_id_for(user, viewer))


def _parse_photo_urls(raw) -> List[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _visible_suggestion_counts(db: Session, post_ids, viewer) -> dict:
    """post_id -> number of top-level suggestions visible to this viewer."""
    ids = list(post_ids)
    if not ids:
        return {}
    q = (
        db.query(Suggestion.post_id, _sql_func.count(Suggestion.id))
        .filter(Suggestion.post_id.in_(ids))
        .filter(Suggestion.parent_id.is_(None))
    )
    q = filter_suggestions_visible(q, viewer)
    return {row[0]: row[1] for row in q.group_by(Suggestion.post_id).all()}


def _helpful_counts(db: Session, suggestion_ids) -> dict:
    """suggestion_id -> number of Helpful votes."""
    ids = list(suggestion_ids)
    if not ids:
        return {}
    rows = (
        db.query(SuggestionVote.suggestion_id, _sql_func.count(SuggestionVote.id))
        .filter(SuggestionVote.suggestion_id.in_(ids))
        .group_by(SuggestionVote.suggestion_id)
        .all()
    )
    return {row[0]: row[1] for row in rows}


def _helpful_counts_by_post(db: Session, post_ids, viewer) -> dict:
    """post_id -> sum of Helpful votes on that post's visible suggestions."""
    ids = list(post_ids)
    if not ids:
        return {}
    q = (
        db.query(Suggestion.post_id, _sql_func.count(SuggestionVote.id))
        .join(SuggestionVote, SuggestionVote.suggestion_id == Suggestion.id)
        .filter(Suggestion.post_id.in_(ids))
    )
    q = filter_suggestions_visible(q, viewer)
    return {row[0]: row[1] for row in q.group_by(Suggestion.post_id).all()}


def _top_suggestion(db: Session, post, viewer, helpful_counts=None) -> Optional[TopSuggestionOut]:
    """Best suggestion if chosen; else the visible top-level suggestion with most Helpful votes;
    else the newest visible top-level suggestion (is_latest=True fallback)."""
    best_id = post.best_suggestion_id
    if best_id is not None:
        best = db.query(Suggestion).filter(Suggestion.id == best_id).first()
        if best is not None and suggestion_visible_to(viewer, best):
            counts = helpful_counts if helpful_counts is not None else _helpful_counts(db, [best.id])
            return TopSuggestionOut(
                id=best.id,
                text=best.text,
                author_name=author_label(best.user, viewer, is_anonymous=False),
                author_public_id=public_id_for(best.user, viewer),
                helpful_count=counts.get(best.id, 0),
                is_best=True,
                is_latest=False,
            )

    visible = (
        filter_suggestions_visible(db.query(Suggestion), viewer)
        .filter(Suggestion.post_id == post.id)
        .filter(Suggestion.parent_id.is_(None))
        .all()
    )
    if not visible:
        return None
    counts = helpful_counts if helpful_counts is not None else _helpful_counts(db, [s.id for s in visible])
    ranked = sorted(
        visible,
        key=lambda s: (counts.get(s.id, 0), s.created_at or datetime.min.replace(tzinfo=timezone.utc)),
        reverse=True,
    )
    top = ranked[0]
    top_count = counts.get(top.id, 0)
    if top_count >= 1:
        return TopSuggestionOut(
            id=top.id,
            text=top.text,
            author_name=author_label(top.user, viewer, is_anonymous=False),
            author_public_id=public_id_for(top.user, viewer),
            helpful_count=top_count,
            is_best=False,
            is_latest=False,
        )

    # No visible suggestion has a vote — fall back to the newest visible one.
    newest = max(
        visible,
        key=lambda s: (s.created_at or datetime.min.replace(tzinfo=timezone.utc), s.id),
    )
    return TopSuggestionOut(
        id=newest.id,
        text=newest.text,
        author_name=author_label(newest.user, viewer, is_anonymous=False),
        author_public_id=public_id_for(newest.user, viewer),
        helpful_count=0,
        is_best=False,
        is_latest=True,
    )


def _serialize_post(db: Session, post, viewer, suggestion_counts=None) -> PostOut:
    counts = suggestion_counts if suggestion_counts is not None else _visible_suggestion_counts(db, [post.id], viewer)
    return PostOut(
        id=post.id,
        text=post.text,
        topic=post.topic,
        area_name=post.area_name,
        latitude=post.latitude,
        longitude=post.longitude,
        photo_urls=_parse_photo_urls(post.photo_urls),
        created_at=post.created_at,
        time_ago=_time_ago(post.created_at),
        author=_author_out(post.user, viewer),
        is_mine=(viewer is not None and viewer.id == post.user_id),
        is_hidden=bool(post.is_hidden) if post.is_hidden is not None else False,
        is_solved=bool(post.is_solved) if post.is_solved is not None else False,
        suggestion_count=counts.get(post.id, 0),
        top_suggestion=_top_suggestion(db, post, viewer),
        municipality=post.municipality,
        ward=post.ward,
    )


def _serialize_suggestion(suggestion, viewer, helpful_count=0, i_voted=False, is_best=False, reply_count=0, replies=None) -> SuggestionOut:
    return SuggestionOut(
        id=suggestion.id,
        text=suggestion.text,
        author=_author_out(suggestion.user, viewer),
        created_at=suggestion.created_at,
        time_ago=_time_ago(suggestion.created_at),
        helpful_count=helpful_count,
        i_voted=i_voted,
        is_best=is_best,
        is_mine=(viewer is not None and viewer.id == suggestion.user_id),
        is_hidden=bool(suggestion.is_hidden) if suggestion.is_hidden is not None else False,
        reply_count=reply_count,
        replies=replies if replies is not None else [],
    )


def _get_post_or_404(db: Session, post_id: int, viewer):
    """Fetch a post; hidden posts 404 for anyone but the author and admins."""
    post = db.query(Post).options(joinedload(Post.user)).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    if not post_visible_to(viewer, post):
        raise HTTPException(status_code=404, detail="Post not found")
    return post


def _haversine(lat1, lon1, lat2, lon2):
    R = 6371000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (math.sin(dphi / 2) ** 2
         + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _post_distance(post, lat, lng):
    """Distance in metres; posts without coordinates sort last."""
    if post.latitude is None or post.longitude is None:
        return float("inf")
    return _haversine(lat, lng, post.latitude, post.longitude)


def _send_notification(db: Session, user_id: int, type_: str, message: str, post_id: int):
    """Create and commit a notification row."""
    notif = Notification(
        user_id=user_id,
        type=type_,
        message=message,
        post_id=post_id,
    )
    db.add(notif)
    db.commit()


# ── 1. POST /api/posts — create a post ───────────────────────────────────────

@router.post("/posts", response_model=PostDetailOut, status_code=status.HTTP_201_CREATED)
@user_limiter.limit("5/hour")
async def create_post(
    request: Request,
    text: str = Form(...),
    topic: str = Form(...),
    area_name: str = Form(...),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    municipality: Optional[str] = Form(None),
    ward: Optional[int] = Form(None),
    photos: Optional[List[UploadFile]] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from fastapi.concurrency import run_in_threadpool

    text = (text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Post text cannot be empty.")
    if len(text) > 500:
        raise HTTPException(status_code=400, detail="Post text must be 500 characters or fewer.")

    topic = (topic or "").strip().lower()
    if topic not in TOPICS_ALLOWED:
        raise HTTPException(
            status_code=400,
            detail=f"topic must be one of: {', '.join(sorted(TOPICS_ALLOWED))}.",
        )

    area_name = (area_name or "").strip()
    if not area_name:
        raise HTTPException(status_code=400, detail="area_name cannot be empty.")
    if len(area_name) > 120:
        raise HTTPException(status_code=400, detail="area_name must be 120 characters or fewer.")

    if contains_blocked_contact(text) or contains_blocked_contact(area_name):
        raise HTTPException(status_code=400, detail=CONTACT_BLOCKED_DETAIL)

    # ── Location validation ───────────────────────────────────────────────────
    # Both or neither must be provided; range check when given.
    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=400, detail="Invalid location.")
    if latitude is not None and longitude is not None:
        if not (-90 <= latitude <= 90) or not (-180 <= longitude <= 180):
            raise HTTPException(status_code=400, detail="Invalid location.")

    # ── Municipality / ward validation ────────────────────────────────────────
    # Both must be given together, or neither.
    if (municipality is None) != (ward is None):
        raise HTTPException(status_code=400, detail="Invalid ward.")
    if municipality is not None and ward is not None:
        if not is_valid_ward(municipality, ward):
            raise HTTPException(status_code=400, detail="Invalid ward.")
        municipality = municipality.strip()

    # ── Photos: exactly the report-photo validation/upload code path ──────────
    ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
    MAX_BYTES = 5 * 1024 * 1024  # 5 MB

    raw_photos = [p for p in (photos or []) if p is not None and p.filename]
    if len(raw_photos) > 3:
        raise HTTPException(status_code=400, detail="A maximum of 3 photos is allowed.")

    photo_bytes_list = []
    for p in raw_photos:
        raw = await p.read()
        if len(raw) > MAX_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"Photo too large. Maximum size is 5 MB (got {len(raw) // 1024} KB).",
            )
        declared_ct = (p.content_type or "").lower().split(";")[0].strip()
        if declared_ct not in ALLOWED_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type '{declared_ct}'. Allowed: JPEG, PNG, WEBP.",
            )
        photo_bytes_list.append(raw)

    uploaded_urls = []
    for raw_bytes in photo_bytes_list:
        try:
            clean = await run_in_threadpool(process_photo, raw_bytes)
        except HTTPException:
            # Rollback: remove anything already uploaded
            for already_url in uploaded_urls:
                try:
                    delete_photo(already_url)
                except Exception:
                    pass
            raise
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Could not process photo: {e}")
        try:
            url = await run_in_threadpool(upload_photo, clean, "image/jpeg")
            uploaded_urls.append(url)
        except Exception as e:
            print(f"[Storage] Upload failed: {e}")
            for already_url in uploaded_urls:
                try:
                    delete_photo(already_url)
                except Exception:
                    pass
            raise HTTPException(
                status_code=502,
                detail="Photo upload failed. Please try again or submit without a photo.",
            )

    post = Post(
        user_id=current_user.id,
        text=text,
        topic=topic,
        area_name=area_name,
        latitude=latitude,
        longitude=longitude,
        photo_urls=json.dumps(uploaded_urls) if uploaded_urls else None,
        is_hidden=False,
        is_solved=False,
        municipality=municipality,
        ward=ward,
    )
    db.add(post)
    db.commit()
    db.refresh(post)

    out = _serialize_post(db, post, current_user)
    return PostDetailOut(**out.model_dump(), best_suggestion_id=post.best_suggestion_id)


# ── 2. GET /api/posts — list posts ────────────────────────────────────────────

@router.get("/posts", response_model=List[PostOut])
@ip_limiter.limit("120/minute")
def list_posts(
    request: Request,
    sort: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    solved: Optional[bool] = Query(None),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    municipality: Optional[str] = Query(None),
    ward: Optional[int] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    # ── Municipality / ward validation ────────────────────────────────────────
    if ward is not None and municipality is None:
        raise HTTPException(status_code=400, detail="Invalid ward.")
    if municipality is not None:
        municipality = municipality.strip()
        if municipality not in MUNICIPALITY_WARDS:
            raise HTTPException(status_code=400, detail="Invalid ward.")
        if ward is not None and not (1 <= ward <= MUNICIPALITY_WARDS[municipality]):
            raise HTTPException(status_code=400, detail="Invalid ward.")

    dbq = db.query(Post).options(joinedload(Post.user))
    # Hidden posts are invisible except to their author and admins.
    dbq = filter_posts_visible(dbq, current_user)

    if topic:
        dbq = dbq.filter(Post.topic == topic.strip().lower())
    if q:
        pattern = f"%{q}%"
        dbq = dbq.filter(
            or_(
                Post.text.ilike(pattern),
                Post.area_name.ilike(pattern),
            )
        )
    if solved is not None:
        dbq = dbq.filter(Post.is_solved == solved)
    if municipality is not None:
        dbq = dbq.filter(Post.municipality == municipality)
        if ward is not None:
            dbq = dbq.filter(Post.ward == ward)

    sort = (sort or "latest").lower()
    if sort not in ("latest", "popular", "nearby"):
        sort = "latest"

    posts = dbq.all()

    if sort == "popular":
        counts = _visible_suggestion_counts(db, [p.id for p in posts], current_user)
        helpful = _helpful_counts_by_post(db, [p.id for p in posts], current_user)
        posts = sorted(
            posts,
            key=lambda p: (
                counts.get(p.id, 0) + helpful.get(p.id, 0),
                p.created_at or datetime.min.replace(tzinfo=timezone.utc),
            ),
            reverse=True,
        )
    elif sort == "nearby" and lat is not None and lng is not None:
        posts = sorted(posts, key=lambda p: _post_distance(p, lat, lng))
    else:
        # latest (also the fallback when nearby is requested without lat/lng)
        posts = sorted(
            posts,
            key=lambda p: p.created_at or datetime.min.replace(tzinfo=timezone.utc),
            reverse=True,
        )

    page = posts[skip: skip + limit]

    suggestion_counts = _visible_suggestion_counts(db, [p.id for p in page], current_user)
    return [_serialize_post(db, p, current_user, suggestion_counts) for p in page]


# ── 3. GET /api/posts/{id} — post detail ─────────────────────────────────────

@router.get("/posts/{post_id}", response_model=PostDetailOut)
@ip_limiter.limit("120/minute")
def get_post(
    request: Request,
    post_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    post = _get_post_or_404(db, post_id, current_user)
    out = _serialize_post(db, post, current_user)
    return PostDetailOut(**out.model_dump(), best_suggestion_id=post.best_suggestion_id)


# ── 4. DELETE /api/posts/{id} — delete a post and its children ───────────────

@router.delete("/posts/{post_id}")
def delete_post(
    post_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    if post.user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="You can only delete your own posts")

    suggestion_ids = [
        row[0] for row in db.query(Suggestion.id).filter(Suggestion.post_id == post_id).all()
    ]

    # Votes on this post's suggestions
    if suggestion_ids:
        db.query(SuggestionVote).filter(SuggestionVote.suggestion_id.in_(suggestion_ids)).delete(
            synchronize_session=False
        )
        # Flags pointing at those suggestions
        db.query(Flag).filter(
            Flag.target_type == "suggestion",
            Flag.target_id.in_(suggestion_ids),
        ).delete(synchronize_session=False)
    # Flags pointing at the post itself
    db.query(Flag).filter(
        Flag.target_type == "post",
        Flag.target_id == post_id,
    ).delete(synchronize_session=False)

    # Notifications referencing this post
    db.query(Notification).filter(Notification.post_id == post_id).delete(
        synchronize_session=False
    )

    db.query(Suggestion).filter(Suggestion.post_id == post_id).delete(synchronize_session=False)
    db.delete(post)
    db.commit()

    # Delete stored photos (errors logged inside delete_photo, never raised)
    for url in _parse_photo_urls(post.photo_urls):
        try:
            delete_photo(url)
        except Exception as e:
            print(f"[Storage] delete post photo failed (non-fatal): {e}")

    return {"message": "Post deleted"}


# ── 5. GET /api/posts/{id}/suggestions — list suggestions ─────────────────────

@router.get("/posts/{post_id}/suggestions", response_model=List[SuggestionOut])
@ip_limiter.limit("120/minute")
def list_suggestions(
    request: Request,
    post_id: int,
    sort: Optional[str] = Query("helpful"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    post = _get_post_or_404(db, post_id, current_user)

    q = (
        db.query(Suggestion)
        .options(joinedload(Suggestion.user))
        .filter(Suggestion.post_id == post_id)
        .filter(Suggestion.parent_id.is_(None))
    )
    # Hidden suggestions appear only to their author and admins.
    q = filter_suggestions_visible(q, current_user)
    suggestions = q.all()

    counts = _helpful_counts(db, [s.id for s in suggestions])
    voted_ids: set = set()
    if current_user is not None and suggestions:
        rows = (
            db.query(SuggestionVote.suggestion_id)
            .filter(
                SuggestionVote.user_id == current_user.id,
                SuggestionVote.suggestion_id.in_([s.id for s in suggestions]),
            )
            .all()
        )
        voted_ids = {row[0] for row in rows}

    if (sort or "helpful").lower() == "newest":
        suggestions = sorted(suggestions, key=lambda s: s.created_at or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    else:
        # helpful: most votes first, ties broken by newest
        suggestions = sorted(
            suggestions,
            key=lambda s: (
                counts.get(s.id, 0),
                s.created_at or datetime.min.replace(tzinfo=timezone.utc),
            ),
            reverse=True,
        )

    result = []
    for s in suggestions:
        # Fetch visible replies for this suggestion
        replies_q = (
            db.query(Suggestion)
            .options(joinedload(Suggestion.user))
            .filter(Suggestion.parent_id == s.id)
        )
        replies_q = filter_suggestions_visible(replies_q, current_user)
        raw_replies = replies_q.order_by(Suggestion.created_at.asc()).all()

        reply_count = len(raw_replies)
        replies = [
            ReplyOut(
                id=r.id,
                parent_id=r.parent_id,
                text=r.text,
                author_name=author_label(r.user, current_user, is_anonymous=False),
                author_public_id=public_id_for(r.user, current_user),
                author_avatar_url=avatar_url_for(r.user, current_user),
                is_mine=(current_user is not None and current_user.id == r.user_id),
                is_hidden=bool(r.is_hidden) if r.is_hidden is not None else False,
                created_at=r.created_at,
            )
            for r in raw_replies
        ]

        result.append(
            _serialize_suggestion(
                s,
                current_user,
                helpful_count=counts.get(s.id, 0),
                i_voted=s.id in voted_ids,
                is_best=(post.best_suggestion_id == s.id),
                reply_count=reply_count,
                replies=replies,
            )
        )
    return result


# ── 6. POST /api/posts/{id}/suggestions — reply to a post ─────────────────────

@router.post(
    "/posts/{post_id}/suggestions",
    response_model=SuggestionOut,
    status_code=status.HTTP_201_CREATED,
)
@user_limiter.limit("30/hour")
def add_suggestion(
    request: Request,
    post_id: int,
    body: SuggestionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = _get_post_or_404(db, post_id, current_user)

    text = (body.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Suggestion text cannot be empty.")
    if len(text) > 500:
        raise HTTPException(status_code=400, detail="Suggestion text must be 500 characters or fewer.")
    if contains_blocked_contact(text):
        raise HTTPException(status_code=400, detail=CONTACT_BLOCKED_DETAIL)

    if body.parent_id is not None:
        # Creating a reply to an existing suggestion
        parent = db.query(Suggestion).filter(
            Suggestion.id == body.parent_id,
            Suggestion.post_id == post_id,
        ).first()
        if not parent:
            raise HTTPException(status_code=404, detail="Parent suggestion not found")
        if not suggestion_visible_to(current_user, parent):
            raise HTTPException(status_code=404, detail="Parent suggestion not found")
        if parent.parent_id is not None:
            raise HTTPException(status_code=400, detail="You cannot reply to a reply.")

        suggestion = Suggestion(
            post_id=post.id,
            user_id=current_user.id,
            text=text,
            is_hidden=False,
            parent_id=parent.id,
        )
        db.add(suggestion)
        db.commit()
        db.refresh(suggestion)

        # Send notification to parent author (not to yourself)
        if parent.user_id != current_user.id:
            parent_author = db.query(User).filter(User.id == parent.user_id).first()
            name = author_label(current_user, parent_author, is_anonymous=False)
            _send_notification(
                db, parent.user_id, 'suggestion_reply',
                f"{name} replied to your suggestion", post.id,
            )

        return _serialize_suggestion(suggestion, current_user)

    # Top-level suggestion (no parent_id)
    suggestion = Suggestion(
        post_id=post.id,
        user_id=current_user.id,
        text=text,
        is_hidden=False,
    )
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)

    # Send notification to post owner (not to yourself)
    if post.user_id != current_user.id:
        recipient = db.query(User).filter(User.id == post.user_id).first()
        name = author_label(current_user, recipient, is_anonymous=False)
        _send_notification(
            db, post.user_id, 'post_suggestion',
            f"{name} suggested a fix on your post", post.id,
        )

    return _serialize_suggestion(suggestion, current_user)


# ── 7. DELETE /api/suggestions/{id} — delete a suggestion ─────────────────────

@router.delete("/suggestions/{suggestion_id}")
def delete_suggestion(
    suggestion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    suggestion = db.query(Suggestion).filter(Suggestion.id == suggestion_id).first()
    if not suggestion:
        raise HTTPException(status_code=404, detail="Suggestion not found")
    if suggestion.user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="You can only delete your own suggestions")

    post = db.query(Post).filter(Post.id == suggestion.post_id).first()

    if suggestion.parent_id is None:
        # Deleting a top-level suggestion: also delete its replies
        reply_ids = [row[0] for row in db.query(Suggestion.id).filter(Suggestion.parent_id == suggestion_id).all()]
        if reply_ids:
            db.query(SuggestionVote).filter(SuggestionVote.suggestion_id.in_(reply_ids)).delete(synchronize_session=False)
            db.query(Flag).filter(Flag.target_type == 'suggestion', Flag.target_id.in_(reply_ids)).delete(synchronize_session=False)
            db.query(Suggestion).filter(Suggestion.parent_id == suggestion_id).delete(synchronize_session=False)

        db.query(SuggestionVote).filter(SuggestionVote.suggestion_id == suggestion_id).delete(
            synchronize_session=False
        )
        db.query(Flag).filter(
            Flag.target_type == "suggestion",
            Flag.target_id == suggestion_id,
        ).delete(synchronize_session=False)
        db.delete(suggestion)

        # If it was the post's best suggestion, clear the pointer.
        if post is not None and post.best_suggestion_id == suggestion_id:
            post.best_suggestion_id = None
    else:
        # Deleting a reply: just delete its flags and the reply row
        db.query(Flag).filter(
            Flag.target_type == "suggestion",
            Flag.target_id == suggestion_id,
        ).delete(synchronize_session=False)
        db.delete(suggestion)

    db.commit()
    return {"message": "Suggestion deleted"}


# ── 8/9. POST & DELETE /api/suggestions/{id}/helpful — Helpful votes ─────────

def _get_voteable_suggestion_or_404(db: Session, suggestion_id: int, viewer):
    """Fetch a suggestion the viewer may act on (hidden ones 404 like reports)."""
    suggestion = (
        db.query(Suggestion)
        .options(joinedload(Suggestion.user))
        .filter(Suggestion.id == suggestion_id)
        .first()
    )
    if not suggestion:
        raise HTTPException(status_code=404, detail="Suggestion not found")
    if not suggestion_visible_to(viewer, suggestion):
        raise HTTPException(status_code=404, detail="Suggestion not found")
    post = db.query(Post).filter(Post.id == suggestion.post_id).first()
    if post is None or not post_visible_to(viewer, post):
        raise HTTPException(status_code=404, detail="Suggestion not found")
    return suggestion


@router.post("/suggestions/{suggestion_id}/helpful")
@user_limiter.limit("60/minute")
def vote_helpful(
    request: Request,
    suggestion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    suggestion = _get_voteable_suggestion_or_404(db, suggestion_id, current_user)

    if suggestion.parent_id is not None:
        raise HTTPException(status_code=400, detail="You cannot vote on a reply.")

    if suggestion.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot vote on your own suggestion.")

    existing = (
        db.query(SuggestionVote)
        .filter(SuggestionVote.user_id == current_user.id, SuggestionVote.suggestion_id == suggestion_id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="You already voted this suggestion helpful.")

    db.add(SuggestionVote(user_id=current_user.id, suggestion_id=suggestion_id))
    try:
        db.commit()
    except sqlalchemy.exc.IntegrityError:
        # Double-tap race: another request inserted the same unique vote.
        db.rollback()
        raise HTTPException(status_code=409, detail="You already voted this suggestion helpful.")

    helpful_count = (
        db.query(_sql_func.count(SuggestionVote.id))
        .filter(SuggestionVote.suggestion_id == suggestion_id)
        .scalar()
    ) or 0
    return {"helpful_count": helpful_count, "i_voted": True}


@router.delete("/suggestions/{suggestion_id}/helpful")
@user_limiter.limit("60/minute")
def unvote_helpful(
    request: Request,
    suggestion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    suggestion = _get_voteable_suggestion_or_404(db, suggestion_id, current_user)

    if suggestion.parent_id is not None:
        raise HTTPException(status_code=400, detail="You cannot vote on a reply.")

    vote = (
        db.query(SuggestionVote)
        .filter(SuggestionVote.user_id == current_user.id, SuggestionVote.suggestion_id == suggestion_id)
        .first()
    )
    if not vote:
        raise HTTPException(status_code=404, detail="You have not voted this suggestion helpful.")

    db.delete(vote)
    db.commit()

    helpful_count = (
        db.query(_sql_func.count(SuggestionVote.id))
        .filter(SuggestionVote.suggestion_id == suggestion_id)
        .scalar()
    ) or 0
    return {"helpful_count": helpful_count, "i_voted": False}


# ── 10. PUT /api/posts/{id}/best — choose the best suggestion ────────────────

@router.put("/posts/{post_id}/best")
def set_best_suggestion(
    post_id: int,
    body: BestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    if post.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the post author can choose the best suggestion.")

    if body.suggestion_id is None:
        post.best_suggestion_id = None
        db.commit()
        return {"best_suggestion_id": None}

    suggestion = db.query(Suggestion).filter(Suggestion.id == body.suggestion_id).first()
    if suggestion is None or suggestion.post_id != post.id:
        raise HTTPException(status_code=400, detail="That suggestion does not belong to this post.")
    if suggestion.parent_id is not None:
        raise HTTPException(status_code=400, detail="You cannot choose a reply as the best suggestion.")
    if suggestion.is_hidden:
        raise HTTPException(status_code=400, detail="You cannot choose a hidden suggestion.")
    if suggestion.user_id == post.user_id:
        raise HTTPException(status_code=400, detail="You cannot choose your own suggestion.")

    post.best_suggestion_id = suggestion.id
    db.commit()
    return {"best_suggestion_id": post.best_suggestion_id}


# ── 11. PUT /api/posts/{id}/solved — mark solved ──────────────────────────────

@router.put("/posts/{post_id}/solved")
def set_post_solved(
    post_id: int,
    body: SolvedIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    if post.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the post author can mark this post solved.")

    post.is_solved = body.solved
    post.solved_at = datetime.now(timezone.utc) if body.solved else None
    db.commit()
    return {"is_solved": post.is_solved}
