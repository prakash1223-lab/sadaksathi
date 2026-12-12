"""Admin endpoints for flag moderation."""
from datetime import datetime, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import distinct, func
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import get_current_admin
from models.comment import Comment
from models.flag import Flag
from models.report import Report
from models.user import User

router = APIRouter(prefix="/admin", tags=["admin"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class FlagEntry(BaseModel):
    flagger_name: str
    reason: str
    details: Optional[str]
    created_at: datetime


class ReasonCount(BaseModel):
    reason: str
    count: int


class CommentContent(BaseModel):
    text: str
    author_name: str
    report_id: int


class ReportContent(BaseModel):
    title: str
    description: Optional[str]
    category: Optional[str]
    area_name: Optional[str]
    photo_url: Optional[str]
    status: str
    reporter_name: str


class FlagGroupOut(BaseModel):
    target_type: str
    target_id: int
    flag_count: int
    latest_at: datetime
    reasons: List[ReasonCount]
    flags: List[FlagEntry]
    is_hidden: bool
    hidden_automatically: bool
    content: dict
    # done-only
    resolution: Optional[str] = None
    handled_by_name: Optional[str] = None
    handled_at: Optional[datetime] = None


class FlagsListOut(BaseModel):
    items: List[FlagGroupOut]
    total: int
    open_total: int


class PatchFlagBody(BaseModel):
    action: Literal["hide", "dismiss", "restore"]


class PatchFlagOut(BaseModel):
    target_type: str
    target_id: int
    is_hidden: bool
    resolved_flags: int


# ── Helpers ───────────────────────────────────────────────────────────────────

def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _build_comment_content(comment: Comment, db: Session) -> dict:
    author = db.query(User).filter(User.id == comment.user_id).first()
    return {
        "text": comment.content,
        "author_name": author.name if author else "(deleted)",
        "report_id": comment.report_id,
    }


def _build_report_content(report: Report, db: Session) -> dict:
    reporter = db.query(User).filter(User.id == report.reporter_id).first()
    return {
        "title": report.title,
        "description": report.description,
        "category": report.category,
        "area_name": report.area_name,
        "photo_url": report.photo_url,
        "status": report.status if isinstance(report.status, str) else report.status.value,
        "reporter_name": reporter.name if reporter else "(deleted)",
    }


def _resolve_open_flags(
    db: Session,
    target_type: str,
    target_id: int,
    resolution: str,
    admin_id: int,
) -> int:
    """Set all open flags of the target to done. Returns count resolved."""
    now = _now_utc()
    flags = (
        db.query(Flag)
        .filter(
            Flag.target_type == target_type,
            Flag.target_id == target_id,
            Flag.status == "open",
        )
        .all()
    )
    for f in flags:
        f.status = "done"
        f.resolution = resolution
        f.resolved_by = admin_id
        f.resolved_at = now
    return len(flags)


def _open_flagger_count(db: Session, target_type: str, target_id: int) -> int:
    return (
        db.query(func.count(distinct(Flag.flagger_id)))
        .filter(
            Flag.target_type == target_type,
            Flag.target_id == target_id,
            Flag.status == "open",
        )
        .scalar()
    ) or 0


# ── B1: GET /admin/flags ──────────────────────────────────────────────────────

@router.get("/flags", response_model=FlagsListOut)
def list_flagged_targets(
    status: Literal["open", "done"] = "open",
    type: Literal["all", "report", "comment"] = "all",
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    # Compute open_total: distinct targets that have at least 1 open flag,
    # counting only targets that still exist (skip orphan flags).
    open_flags_pairs = (
        db.query(Flag.target_type, Flag.target_id)
        .filter(Flag.status == "open")
        .distinct()
        .all()
    )
    open_total = 0
    for ttype, tid in open_flags_pairs:
        if ttype == "comment":
            if db.query(Comment).filter(Comment.id == tid).first():
                open_total += 1
        else:
            if db.query(Report).filter(Report.id == tid).first():
                open_total += 1

    # Collect all flag rows, then group in Python (simpler cross-DB).
    base_q = db.query(Flag)
    if type != "all":
        base_q = base_q.filter(Flag.target_type == type)

    all_flags = base_q.all()

    # Group by (target_type, target_id).
    from collections import defaultdict
    groups: dict[tuple, list[Flag]] = defaultdict(list)
    for f in all_flags:
        groups[(f.target_type, f.target_id)].append(f)

    # Filter groups by requested status:
    # "open"  → target has at least one open flag
    # "done"  → ALL flags of the target are done
    result_groups = []
    for (ttype, tid), flags in groups.items():
        has_open = any(f.status == "open" for f in flags)
        all_done = all(f.status == "done" for f in flags)
        if status == "open" and not has_open:
            continue
        if status == "done" and not all_done:
            continue

        # Verify target exists; skip orphans.
        if ttype == "comment":
            target_obj = db.query(Comment).filter(Comment.id == tid).first()
            if not target_obj:
                continue
        else:
            target_obj = db.query(Report).filter(Report.id == tid).first()
            if not target_obj:
                continue

        result_groups.append((ttype, tid, flags, target_obj))

    # Sort: open → latest flag first; done → newest resolved_at first
    if status == "open":
        result_groups.sort(
            key=lambda x: max(
                (f.created_at for f in x[2]),
                default=datetime.min.replace(tzinfo=timezone.utc),
            ),
            reverse=True,
        )
    else:
        def _latest_resolved(flags):
            resolved = [f.resolved_at for f in flags if f.resolved_at]
            return max(resolved) if resolved else datetime.min.replace(tzinfo=timezone.utc)
        result_groups.sort(key=lambda x: _latest_resolved(x[2]), reverse=True)

    total = len(result_groups)
    start = (page - 1) * limit
    page_groups = result_groups[start: start + limit]

    items = []
    for (ttype, tid, flags, target_obj) in page_groups:
        # Build flagger info map
        flagger_cache: dict[int, str] = {}
        def _flagger_name(flagger_id: int) -> str:
            if flagger_id not in flagger_cache:
                u = db.query(User).filter(User.id == flagger_id).first()
                flagger_cache[flagger_id] = u.name if u else "(deleted)"
            return flagger_cache[flagger_id]

        open_flags = [f for f in flags if f.status == "open"]
        flag_count = len(open_flags) if status == "open" else len(flags)

        # Collect created_at timestamps from open flags for "open" list,
        # all flags for "done" list.
        time_flags = open_flags if status == "open" else flags
        latest_at = max(
            (f.created_at for f in time_flags if f.created_at),
            default=_now_utc(),
        )

        # Reasons aggregation (open flags for open list, all flags for done).
        reason_flags = open_flags if status == "open" else flags
        reason_counts: dict[str, int] = {}
        for f in reason_flags:
            reason_counts[f.reason] = reason_counts.get(f.reason, 0) + 1
        reasons = [ReasonCount(reason=r, count=c) for r, c in reason_counts.items()]

        # Flags list (open flags for open, all for done).
        flags_out = [
            FlagEntry(
                flagger_name=_flagger_name(f.flagger_id),
                reason=f.reason,
                details=f.details,
                created_at=f.created_at,
            )
            for f in reason_flags
        ]

        is_hidden = bool(target_obj.is_hidden)
        # hidden_automatically: comment is_hidden AND was hidden by open flags
        # (i.e., there are open flags and it's hidden, meaning auto-hide fired).
        # Only possible for comments.
        hidden_automatically = (
            ttype == "comment"
            and is_hidden
            and len(open_flags) > 0
        )

        # Content
        if ttype == "comment":
            content = _build_comment_content(target_obj, db)
        else:
            content = _build_report_content(target_obj, db)

        item = FlagGroupOut(
            target_type=ttype,
            target_id=tid,
            flag_count=flag_count,
            latest_at=latest_at,
            reasons=reasons,
            flags=flags_out,
            is_hidden=is_hidden,
            hidden_automatically=hidden_automatically,
            content=content,
        )

        # Done-only extras
        if status == "done":
            done_flags = [f for f in flags if f.status == "done" and f.resolved_at]
            if done_flags:
                latest_flag = max(done_flags, key=lambda f: f.resolved_at)
                handler = (
                    db.query(User).filter(User.id == latest_flag.resolved_by).first()
                    if latest_flag.resolved_by
                    else None
                )
                item.resolution = latest_flag.resolution
                item.handled_by_name = handler.name if handler else None
                item.handled_at = latest_flag.resolved_at

        items.append(item)

    return FlagsListOut(items=items, total=total, open_total=open_total)


# ── B2: PATCH /admin/flags/{target_type}/{target_id} ─────────────────────────

@router.patch("/flags/{target_type}/{target_id}", response_model=PatchFlagOut)
def moderate_target(
    target_type: str,
    target_id: int,
    body: PatchFlagBody,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    if target_type not in ("comment", "report"):
        raise HTTPException(status_code=404, detail="Target not found")

    # Fetch target
    if target_type == "comment":
        target = db.query(Comment).filter(Comment.id == target_id).first()
    else:
        target = db.query(Report).filter(Report.id == target_id).first()

    if not target:
        raise HTTPException(status_code=404, detail="Target not found")

    action = body.action
    is_hidden = bool(target.is_hidden)

    if action == "hide":
        target.is_hidden = True
        resolved = _resolve_open_flags(db, target_type, target_id, "hidden", admin.id)
        db.commit()
        return PatchFlagOut(
            target_type=target_type,
            target_id=target_id,
            is_hidden=True,
            resolved_flags=resolved,
        )

    elif action == "dismiss":
        if is_hidden:
            raise HTTPException(
                status_code=400,
                detail="Use restore or hide for a hidden item.",
            )
        resolved = _resolve_open_flags(db, target_type, target_id, "dismissed", admin.id)
        db.commit()
        return PatchFlagOut(
            target_type=target_type,
            target_id=target_id,
            is_hidden=False,
            resolved_flags=resolved,
        )

    elif action == "restore":
        target.is_hidden = False
        resolved = _resolve_open_flags(db, target_type, target_id, "restored", admin.id)
        db.commit()
        return PatchFlagOut(
            target_type=target_type,
            target_id=target_id,
            is_hidden=False,
            resolved_flags=resolved,
        )
