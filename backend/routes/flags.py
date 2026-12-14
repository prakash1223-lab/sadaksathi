import sqlalchemy.exc
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from sqlalchemy import func, distinct
from pydantic import BaseModel, Field
from typing import Optional, Literal

from core.database import get_db
from core.security import get_current_user
from core.privacy import (
    _is_anonymous,
    _is_hidden,
    is_privileged,
    post_visible_to,
    suggestion_visible_to,
)
from core.limiter import user_limiter
from models.flag import Flag
from models.report import Report
from models.comment import Comment
from models.post import Post
from models.suggestion import Suggestion
from models.user import User

router = APIRouter(tags=["flags"])


# ── Schema ────────────────────────────────────────────────────────────────────

class FlagIn(BaseModel):
    target_type: Literal["report", "comment", "post", "suggestion"]
    target_id: int
    reason: Literal["spam", "abuse", "personal_info", "false_info", "other"]
    details: Optional[str] = Field(None, max_length=300)


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post("/flags", status_code=status.HTTP_201_CREATED)
@user_limiter.limit("10/hour")
def create_flag(
    request: Request,
    body: FlagIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Flag a report, comment, post, or suggestion for moderation (login required)."""

    # Normalise details: strip whitespace; empty string becomes None.
    details = body.details.strip() if body.details else None
    if details == "":
        details = None

    # ── a) Target must exist ──────────────────────────────────────────────────
    if body.target_type == "report":
        report = db.query(Report).filter(Report.id == body.target_id).first()
        if not report:
            raise HTTPException(status_code=404, detail="Not found")
        owner_id = report.reporter_id
        # ── b) Anonymous or hidden report rule ───────────────────────────────
        if (_is_anonymous(report) or _is_hidden(report)) and not is_privileged(current_user, report):
            raise HTTPException(status_code=404, detail="Not found")

    elif body.target_type == "comment":
        comment = db.query(Comment).filter(Comment.id == body.target_id).first()
        if not comment:
            raise HTTPException(status_code=404, detail="Not found")
        owner_id = comment.user_id
        # The comment's report must also be visible to this user.
        report = db.query(Report).filter(Report.id == comment.report_id).first()
        if not report:
            raise HTTPException(status_code=404, detail="Not found")
        # ── b) Anonymous or hidden report rule ───────────────────────────────
        if (_is_anonymous(report) or _is_hidden(report)) and not is_privileged(current_user, report):
            raise HTTPException(status_code=404, detail="Not found")

    elif body.target_type == "post":
        post = db.query(Post).filter(Post.id == body.target_id).first()
        if not post:
            raise HTTPException(status_code=404, detail="Not found")
        if not post_visible_to(current_user, post):
            raise HTTPException(status_code=404, detail="Not found")
        owner_id = post.user_id

    else:  # "suggestion"
        suggestion = db.query(Suggestion).filter(Suggestion.id == body.target_id).first()
        if not suggestion:
            raise HTTPException(status_code=404, detail="Not found")
        if not suggestion_visible_to(current_user, suggestion):
            raise HTTPException(status_code=404, detail="Not found")
        # The suggestion's post must also be visible.
        post = db.query(Post).filter(Post.id == suggestion.post_id).first()
        if not post or not post_visible_to(current_user, post):
            raise HTTPException(status_code=404, detail="Not found")
        owner_id = suggestion.user_id

    # ── c) Cannot flag your own content ──────────────────────────────────────
    if owner_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot flag your own post.",
        )

    # ── d) Already flagged by this user ──────────────────────────────────────
    existing = (
        db.query(Flag)
        .filter(
            Flag.flagger_id == current_user.id,
            Flag.target_type == body.target_type,
            Flag.target_id == body.target_id,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already flagged this.",
        )

    # ── Create the flag ───────────────────────────────────────────────────────
    flag = Flag(
        target_type=body.target_type,
        target_id=body.target_id,
        flagger_id=current_user.id,
        reason=body.reason,
        details=details,
    )
    db.add(flag)
    try:
        db.commit()
    except sqlalchemy.exc.IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You already flagged this.")

    # ── Auto-hide comment if >= 3 distinct open flaggers ─────────────────────
    if body.target_type == "comment":
        open_flaggers = (
            db.query(func.count(distinct(Flag.flagger_id)))
            .filter(
                Flag.target_type == "comment",
                Flag.target_id == body.target_id,
                Flag.status == "open",
            )
            .scalar()
        ) or 0
        if open_flaggers >= 3:
            comment = db.query(Comment).filter(Comment.id == body.target_id).first()
            if comment and not comment.is_hidden:
                comment.is_hidden = True
                db.commit()

    # ── Auto-hide suggestion if >= 3 distinct open flaggers ──────────────────
    elif body.target_type == "suggestion":
        open_flaggers = (
            db.query(func.count(distinct(Flag.flagger_id)))
            .filter(
                Flag.target_type == "suggestion",
                Flag.target_id == body.target_id,
                Flag.status == "open",
            )
            .scalar()
        ) or 0
        if open_flaggers >= 3:
            suggestion = db.query(Suggestion).filter(Suggestion.id == body.target_id).first()
            if suggestion and not suggestion.is_hidden:
                suggestion.is_hidden = True
                db.commit()
                # Clear best_suggestion_id if this was the post's best.
                parent_post = db.query(Post).filter(Post.id == suggestion.post_id).first()
                if parent_post and parent_post.best_suggestion_id == suggestion.id:
                    parent_post.best_suggestion_id = None
                    db.commit()

    # NOTE: POSTs are never auto-hidden; only an admin can hide a post.

    return {"message": "Thanks. A moderator will check this."}
