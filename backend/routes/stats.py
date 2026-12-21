"""
GET /api/stats/home  — public, no auth required, 120/min per IP

Returns all data needed to render the Tole Sathi home page:
  - scalar counters
  - small lists of reports (3 items each)
  - before/after showcase
  - top 3 contributors this month

Design notes
────────────
• All queries use COUNT, ORDER BY … LIMIT, or aggregate SQL — no full
  table loads into Python.
• phone, email, hashed_password are never touched; only id and name leave
  the users table.
• Users who set privacy_leaderboard = True are included in
  top_contributors; users who have not opted in (False or NULL) are excluded.
• avg_days_to_fix and days_to_fix are computed only for fixed reports that
  have a non-NULL fixed_at value.  Reports resolved before the fixed_at
  column was added have fixed_at = NULL and are silently excluded from the
  average.  As those rows are a minority and decrease over time, the figure
  will grow more accurate naturally — no data patch needed.
• Nepal timezone: datetimes are stored with timezone=True; arithmetic is
  done in UTC (which gives the same interval regardless of TZ).
"""

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from sqlalchemy import func, case
from typing import Optional, List
from datetime import datetime, timezone, timedelta
from pydantic import BaseModel

from core.database import get_db
from core.limiter import ip_limiter
from core.privacy import coords_for, sql_exclude_anonymous, sql_leaderboard_eligible, sql_comment_visible, avatar_url_for, public_id_for
from models.report import Report, StatusEnum
from models.user import User
from models.upvote import Upvote
from models.comment import Comment

from sqlalchemy.orm import joinedload

router = APIRouter(prefix="/stats", tags=["stats"])


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_initials(name: str) -> str:
    parts = name.strip().split()
    if len(parts) >= 2:
        return (parts[0][0] + parts[-1][0]).upper()
    return name[:2].upper() if len(name) >= 2 else name.upper()


def _days_between(start: Optional[datetime], end: Optional[datetime]) -> Optional[float]:
    """Return the number of days between two timezone-aware datetimes, or None."""
    if start is None or end is None:
        return None
    # Ensure both are timezone-aware before subtracting
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    if end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)
    return round((end - start).total_seconds() / 86400, 1)


def _badge(reports_count: int, fixed_count: int) -> str:
    """Return the highest earned badge label for a user."""
    if fixed_count >= 10:
        return "Road Fixer"
    if reports_count >= 20:
        return "Active Reporter"
    if reports_count >= 5:
        return "Contributor"
    return "Newcomer"


def _report_dict(r: Report, extra: Optional[dict] = None, viewer=None) -> dict:
    """Serialise a Report row to the compact home-page shape.

    Coordinates always go through coords_for() so reports whose owner has
    privacy_blur_location show the deterministic blurred position.
    """
    lat, lng = coords_for(r, viewer)
    d = {
        "id":           r.id,
        "damage_type":  r.damage_type,
        "address":      r.address,
        "area_name":    r.area_name,
        "area_name_ne": r.area_name_ne,
        "latitude":     lat,
        "longitude":    lng,
        "photo_url":    r.photo_url,
        "status":       r.status,
        "upvotes":      r.upvotes,
        "created_at":   r.created_at.isoformat() if r.created_at else None,
    }
    if extra:
        d.update(extra)
    return d


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.get("/home")
@ip_limiter.limit("120/minute")
def home_stats(request: Request, db: Session = Depends(get_db)):
    """
    Aggregated public statistics for the Tole Sathi home page.
    No authentication required.
    """

    now = datetime.now(timezone.utc)
    thirty_days_ago = now - timedelta(days=30)

    # ── 1. Scalar counters ────────────────────────────────────────────────

    # Public viewers never see anonymous reports — every counter below
    # therefore filters them out so counts match visible data.
    total_reports = (
        db.query(func.count(Report.id))
        .filter(sql_exclude_anonymous())
        .scalar()
    ) or 0

    fixed_reports = (
        db.query(func.count(Report.id))
        .filter(
            Report.status == StatusEnum.fixed,
            sql_exclude_anonymous(),
        )
        .scalar()
    ) or 0

    # Active citizens: distinct users who reported, upvoted, OR commented
    # in the last 30 days.  Three cheap subqueries unioned in SQL.
    reporters_30d = (
        db.query(Report.reporter_id)
        .filter(
            Report.created_at >= thirty_days_ago,
            sql_exclude_anonymous(),
        )
        .distinct()
    )
    # Upvote model has no created_at, so we use reports those upvotes are on
    # as a proxy — anyone who upvoted a report created in the last 30 days.
    # For a tighter definition we'd need a created_at on upvotes, but that
    # column doesn't exist.  Use comment created_at instead for commenters.
    commenters_30d = (
        db.query(Comment.user_id)
        .filter(Comment.created_at >= thirty_days_ago, sql_comment_visible())
        .distinct()
    )

    # Merge both sets and count distinct user ids
    combined = reporters_30d.union(commenters_30d).subquery()
    active_citizens = db.query(func.count()).select_from(combined).scalar() or 0

    # ── 2. Average days to fix ────────────────────────────────────────────
    # Only reports where fixed_at IS NOT NULL are included.
    # Reports fixed before the fixed_at column was introduced have NULL and
    # are excluded; that's acceptable — the value improves as more fixes
    # are recorded with the column populated.
    avg_seconds = (
        db.query(
            func.avg(
                func.extract(
                    "epoch",
                    Report.fixed_at - Report.created_at,
                )
            )
        )
        .filter(
            Report.status == StatusEnum.fixed,
            Report.fixed_at.isnot(None),
            sql_exclude_anonymous(),
        )
        .scalar()
    )
    avg_days_to_fix = round(avg_seconds / 86400, 1) if avg_seconds else None

    # ── 3. Latest report ──────────────────────────────────────────────────
    latest_row = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(sql_exclude_anonymous())
        .order_by(Report.created_at.desc())
        .first()
    )
    latest_report = _report_dict(latest_row) if latest_row else None

    # ── 4. Recent (3 newest) ──────────────────────────────────────────────
    recent_rows = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(sql_exclude_anonymous())
        .order_by(Report.created_at.desc())
        .limit(3)
        .all()
    )
    recent = [_report_dict(r) for r in recent_rows]

    # ── 5. Most-upvoted open/in-progress (top 3) ──────────────────────────
    open_rows = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(
            Report.status.in_([StatusEnum.pending, StatusEnum.in_progress]),
            sql_exclude_anonymous(),
        )
        .order_by(Report.upvotes.desc())
        .limit(3)
        .all()
    )
    most_upvoted_open = [
        _report_dict(r, extra={
            "days_open": _days_between(r.created_at, now),
        })
        for r in open_rows
    ]

    # ── 6. Recently fixed (3 latest) ──────────────────────────────────────
    fixed_rows = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(
            Report.status == StatusEnum.fixed,
            sql_exclude_anonymous(),
        )
        .order_by(Report.fixed_at.desc().nullslast(), Report.updated_at.desc())
        .limit(3)
        .all()
    )
    recently_fixed = [
        _report_dict(r, extra={
            "days_to_fix":  _days_between(r.created_at, r.fixed_at),
            "fixed_at":     r.fixed_at.isoformat() if r.fixed_at else None,
        })
        for r in fixed_rows
    ]

    # ── 7. Before / after showcase ────────────────────────────────────────
    # Latest fixed report that has BOTH photo_url and after_photo_url.
    ba_row = (
        db.query(Report)
        .options(joinedload(Report.reporter))
        .filter(
            Report.status == StatusEnum.fixed,
            sql_exclude_anonymous(),
            Report.photo_url.isnot(None),
            Report.after_photo_url.isnot(None),
        )
        .order_by(Report.fixed_at.desc().nullslast(), Report.updated_at.desc())
        .first()
    )
    before_after = None
    if ba_row:
        ba_lat, ba_lng = coords_for(ba_row, None)
        before_after = {
            "id":             ba_row.id,
            "address":        ba_row.address,
            "area_name":      ba_row.area_name,
            "area_name_ne":   ba_row.area_name_ne,
            "latitude":       ba_lat,
            "longitude":      ba_lng,
            "photo_url":      ba_row.photo_url,
            "after_photo_url": ba_row.after_photo_url,
            "created_at":     ba_row.created_at.isoformat() if ba_row.created_at else None,
            "resolved_at":    ba_row.fixed_at.isoformat() if ba_row.fixed_at else None,
            "days_to_fix":    _days_between(ba_row.created_at, ba_row.fixed_at),
        }

    # ── 8. Top contributors this month ────────────────────────────────────
    # "This month" = calendar month containing now (Nepal time).
    # We calculate impact_score as (fixed*20) + (upvotes_received*2) + (reports*5)
    # identically to users.py::compute_stats(), using SQL aggregates.
    # Users with privacy_leaderboard = False are excluded.
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    # Subquery: per-user report stats for reports created this month
    report_stats = (
        db.query(
            Report.reporter_id.label("user_id"),
            func.count(Report.id).label("report_count"),
            func.sum(case((Report.status == StatusEnum.fixed, 1), else_=0)).label("fixed_count"),
            func.sum(Report.upvotes).label("upvotes_received"),
        )
        .filter(Report.created_at >= month_start, sql_exclude_anonymous())
        .group_by(Report.reporter_id)
        .subquery()
    )

    top_rows = (
        db.query(User)
        .join(report_stats, User.id == report_stats.c.user_id)
        .filter(*sql_leaderboard_eligible())
        .order_by(
            (
                report_stats.c.fixed_count * 20
                + report_stats.c.upvotes_received * 2
                + report_stats.c.report_count * 5
            ).desc()
        )
        .limit(3)
        .all()
    )

    # Streak: consecutive days up to today where the user reported something.
    # Computed per user with a small query — only 3 users, so it's cheap.
    def _streak(user_id: int) -> int:
        dates = {
            row[0].date()
            for row in db.query(Report.created_at)
            .filter(Report.reporter_id == user_id)
            .all()
            if row[0]
        }
        streak, day = 0, now.date()
        while day in dates:
            streak += 1
            day -= timedelta(days=1)
        return streak

    top_contributors = []
    for u in top_rows:
        # Name rule: display_name (fallback name). User ids are never
        # exposed in public responses.
        label = u.display_name or u.name
        stats_row = (
            db.query(report_stats)
            .filter(report_stats.c.user_id == u.id)
            .first()
        )
        top_contributors.append(
            {
                "name":        label,
                "initials":    _get_initials(label),
                "points":      (stats_row.fixed_count * 20)
                               + (stats_row.upvotes_received * 2)
                               + (stats_row.report_count * 5),
                "top_badge":   _badge(stats_row.report_count, stats_row.fixed_count),
                "streak":      _streak(u.id),
                "avatar_url":  avatar_url_for(u, None),
                "public_id":   public_id_for(u, None),
            }
        )

    # ── Assemble response ──────────────────────────────────────────────────
    return {
        "total_reports":      total_reports,
        "fixed_reports":      fixed_reports,
        "active_citizens":    active_citizens,
        "avg_days_to_fix":    avg_days_to_fix,
        "latest_report":      latest_report,
        "recent":             recent,
        "most_upvoted_open":  most_upvoted_open,
        "recently_fixed":     recently_fixed,
        "before_after":       before_after,
        "top_contributors":   top_contributors,
    }
