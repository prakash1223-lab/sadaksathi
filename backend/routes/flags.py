import sqlalchemy.exc
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from sqlalchemy import func, distinct
from pydantic import BaseModel, Field
from typing import Optional, Literal

from core.database import get_db
from core.security import get_current_user
from core.privacy import _is_anonymous, _is_hidden, is_privileged
from core.limiter import user_limiter
from models.flag import Flag
from models.report import Report
from models.comment import Comment
from models.user import User

router = APIRouter(tags=["flags"])


# ── Schema ────────────────────────────────────────────────────────────────────

class FlagIn(BaseModel):
    target_type: Literal["report", "comment"]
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
    """Flag a report or comment for moderation (login required)."""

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

    else:  # "comment"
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

    return {"message": "Thanks. A moderator will check this."}
