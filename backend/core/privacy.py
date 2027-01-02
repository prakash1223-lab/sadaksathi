"""
Privacy enforcement helpers — single owner of every privacy rule.

Rules implemented here:
1. Anonymous reports are invisible to the public (see exclude_anonymous).
2. Author labels: display_name (fallback name) only when privacy_show_name,
   otherwise "A citizen"; never phone/email/user id in public responses.
3. Approximate location: deterministic per-report offset (<= 500 m, seeded by
   report id) whenever the owner has privacy_blur_location and the viewer is
   not the owner or an admin.

NULL safety
───────────
All privacy columns may be NULL in the database (Postgres has no DEFAULT
clause on these columns; SQLite rows pre-dating the column also have NULL).
The in-Python helpers below apply the model defaults explicitly rather than
relying on truthiness, so NULL is never accidentally treated as a restrictive
value. The SQL filters use ``OR col IS NULL`` / ``OR col IS NOT NULL`` instead
of a bare ``== False`` / ``== True`` comparison, which would exclude NULL rows
on most databases.

  Column                  NULL treated as (model default)
  ──────────────────────  ────────────────────────────────
  is_anonymous            False   (not anonymous)
  privacy_show_name       True    (show name)
  privacy_anonymous       False   (not anonymous)
  privacy_blur_location   False   (do not blur)
  privacy_exact_location  True    (exact OK)
  privacy_leaderboard     False   (opt-in; not on leaderboard)
"""

import hashlib
import math
import secrets
from typing import Optional

from sqlalchemy import or_, and_ as _sql_and
from models.report import Report
from models.user import User

BLUR_RADIUS_MIN_M = 250.0
BLUR_RADIUS_MAX_M = 500.0

# ~550 m in degrees; used to widen bbox/nearby candidate windows so blurred
# pins do not silently vanish from filtered queries.
BLUR_PAD_DEGREES = 0.005

M_PER_DEG_LAT = 111320.0


# ── NULL-safe attribute readers ───────────────────────────────────────────────

def _is_anonymous(report) -> bool:
    """report.is_anonymous — NULL treated as False."""
    v = report.is_anonymous
    return bool(v) if v is not None else False


def _is_hidden(obj) -> bool:
    """obj.is_hidden — NULL treated as False."""
    v = obj.is_hidden
    return bool(v) if v is not None else False


def _privacy_show_name(user) -> bool:
    """user.privacy_show_name — NULL treated as True."""
    v = user.privacy_show_name
    return bool(v) if v is not None else True


def _privacy_blur_location(user) -> bool:
    """user.privacy_blur_location — NULL treated as False."""
    v = user.privacy_blur_location
    return bool(v) if v is not None else False


def _privacy_leaderboard(user) -> bool:
    """user.privacy_leaderboard — NULL treated as False."""
    v = user.privacy_leaderboard
    return bool(v) if v is not None else False


# ── Core helpers ──────────────────────────────────────────────────────────────

def is_privileged(viewer, report) -> bool:
    """True if the viewer is the report's owner or an admin."""
    if viewer is None:
        return False
    if viewer.is_admin:
        return True
    return viewer.id == report.reporter_id


def blur_offset_m(report_id: int):
    """Deterministic (angle_rad, radius_m) for a report id.

    radius_m is in [250, 500) so the offset is never near-zero and never
    exceeds 500 m. Pure function of report_id — repeated requests always
    produce the same displayed position.
    """
    d = hashlib.sha256(f"blur:{report_id}".encode()).digest()
    angle = (int.from_bytes(d[:8], "big") / 2**64) * 2 * math.pi
    radius = BLUR_RADIUS_MIN_M + (int.from_bytes(d[8:16], "big") / 2**64) * (
        BLUR_RADIUS_MAX_M - BLUR_RADIUS_MIN_M
    )
    return angle, radius


def blurred_coords(report):
    """Deterministically blurred (lat, lng) for a report, 6-decimal floats."""
    lat, lng = report.latitude, report.longitude
    angle, r = blur_offset_m(report.id)
    dlat = (r * math.cos(angle)) / M_PER_DEG_LAT
    # Haversine-correct longitude scaling at this latitude.
    dlng = (r * math.sin(angle)) / (M_PER_DEG_LAT * math.cos(math.radians(lat)))
    return round(lat + dlat, 6), round(lng + dlng, 6)


def coords_for(report, viewer):
    """Coordinates a given viewer is allowed to see for this report."""
    if is_privileged(viewer, report):
        return report.latitude, report.longitude
    reporter = getattr(report, "reporter", None)
    if reporter is not None and _privacy_blur_location(reporter):
        return blurred_coords(report)
    return report.latitude, report.longitude


def author_label(user, viewer, is_anonymous: bool = False) -> str:
    """Public-safe author label for a user.

    Privileged viewer (the user themself or an admin) always gets the real
    display name. Anonymous report or privacy_show_name off → "A citizen"
    for everyone else.

    NULL safety: privacy_show_name NULL is treated as True (show name).
    display_name is a real Column; None means unset, fall back to name.
    """
    if user is None:
        return "A citizen"
    # display_name is a proper column — no getattr fallback needed.
    name = user.display_name or user.name
    if viewer is not None and (viewer.is_admin or viewer.id == user.id):
        return name
    if is_anonymous:
        return "A citizen"
    if not _privacy_show_name(user):
        return "A citizen"
    return name


def serialize_report(report, viewer, upvoted_ids=None, comment_counts=None) -> dict:
    """Full ReportOut-shaped dict with all privacy rules applied.

    upvoted_ids: set of report_ids the current viewer has upvoted, or None.
    comment_counts: dict of report_id -> int comment count, or None.
    Callers that pass None get has_upvoted=False and comment_count=0.
    """
    lat, lng = coords_for(report, viewer)
    privileged = is_privileged(viewer, report)
    if privileged:
        reporter = {
            "id": report.reporter_id,
            # display_name is a real column; None falls back to name.
            "name": report.reporter.display_name or report.reporter.name,
            "phone": report.reporter.phone or "",
            "avatar_url": avatar_url_for(report.reporter, viewer),
            "public_id": None if _is_anonymous(report) else public_id_for(report.reporter, viewer),
        }
        reporter_id = report.reporter_id
    else:
        reporter = {
            "id": 0,
            "name": author_label(
                report.reporter, viewer, _is_anonymous(report)
            ),
            "phone": "",
            "avatar_url": None if _is_anonymous(report) else avatar_url_for(report.reporter, viewer),
            "public_id": None if _is_anonymous(report) else public_id_for(report.reporter, viewer),
        }
        reporter_id = 0

    has_upvoted = False
    if upvoted_ids is not None and viewer is not None:
        has_upvoted = report.id in upvoted_ids

    comment_count = 0
    if comment_counts is not None:
        comment_count = comment_counts.get(report.id, 0)

    return {
        "id": report.id,
        "title": report.title,
        "description": report.description,
        "latitude": lat,
        "longitude": lng,
        "address": report.address,
        "area_name": report.area_name,
        "area_name_ne": report.area_name_ne,
        "severity": report.severity,
        "status": report.status,
        "damage_type": report.damage_type,
        "category": report.category,
        "subcategory": report.subcategory,
        "is_anonymous": _is_anonymous(report),
        "is_hidden": _is_hidden(report),
        "photo_url": report.photo_url,
        "after_photo_url": report.after_photo_url,
        "upvotes": report.upvotes,
        "ai_confidence": report.ai_confidence,
        "reporter_id": reporter_id,
        "reporter": reporter,
        "created_at": report.created_at,
        "updated_at": report.updated_at,
        "fixed_at": report.fixed_at,
        "extra_photo_urls": report.extra_photo_urls,
        "has_upvoted": has_upvoted,
        "comment_count": comment_count,
        "municipality": report.municipality,
        "ward": report.ward,
    }


# ── NULL-safe SQL filter helpers ──────────────────────────────────────────────

def exclude_anonymous(q):
    """Filter query to non-anonymous, non-hidden reports.

    Excludes both anonymous reports AND hidden reports from public views.
    NULL-safe: treats NULL as False (not anonymous / not hidden), so rows
    without the flag set remain visible to the public.
    """
    return q.filter(
        or_(Report.is_anonymous == False, Report.is_anonymous.is_(None)),
        or_(Report.is_hidden == False, Report.is_hidden.is_(None)),
    )  # noqa: E712


def sql_leaderboard_eligible():
    """SQLAlchemy filter expressions for users eligible for the leaderboard.

    A user is eligible when privacy_leaderboard is exactly True (opt-in)
    AND privacy_show_name is True (or NULL → True).
    Returns a list of filter expressions suitable for .filter(*exprs).
    """
    return [
        User.privacy_leaderboard == True,                                               # noqa: E712
        or_(User.privacy_show_name == True, User.privacy_show_name.is_(None)),          # noqa: E712
    ]


def sql_exclude_anonymous():
    """SQLAlchemy expression True for non-anonymous, non-hidden reports (NULL-safe).
    Excludes both anonymous reports AND hidden reports from public views.
    """
    return _sql_and(
        or_(Report.is_anonymous == False, Report.is_anonymous.is_(None)),
        or_(Report.is_hidden == False, Report.is_hidden.is_(None)),
    )  # noqa: E712


def sql_exclude_hidden():
    """SQLAlchemy expression that is True for non-hidden reports (NULL-safe)."""
    return or_(Report.is_hidden == False, Report.is_hidden.is_(None))  # noqa: E712


def sql_comment_visible():
    """SQLAlchemy expression that is True for non-hidden comments (NULL-safe)."""
    from models.comment import Comment
    return or_(Comment.is_hidden == False, Comment.is_hidden.is_(None))  # noqa: E712


# ── Community posts / suggestions visibility ──────────────────────────────────
# Same rule as reports and comments: hidden content is invisible to the public,
# but always visible to its author and to admins.

def is_post_privileged(viewer, post) -> bool:
    """True if the viewer is the post's author or an admin."""
    if viewer is None:
        return False
    if viewer.is_admin:
        return True
    return viewer.id == post.user_id


def post_visible_to(viewer, post) -> bool:
    """Hidden posts are visible only to their author and admins."""
    return (not _is_hidden(post)) or is_post_privileged(viewer, post)


def suggestion_visible_to(viewer, suggestion) -> bool:
    """Hidden suggestions are visible only to their author and admins."""
    if not _is_hidden(suggestion):
        return True
    if viewer is None:
        return False
    if viewer.is_admin:
        return True
    return viewer.id == suggestion.user_id


def sql_post_visible(viewer=None):
    """SQLAlchemy expression True for posts this viewer may see (NULL-safe).

    Admins get None (no filter — they see everything), everyone else gets
    "not hidden OR mine".
    """
    from models.post import Post
    if viewer is not None and viewer.is_admin:
        return None
    visible = or_(Post.is_hidden == False, Post.is_hidden.is_(None))  # noqa: E712
    if viewer is not None:
        visible = or_(visible, Post.user_id == viewer.id)
    return visible


def sql_suggestion_visible(viewer=None):
    """SQLAlchemy expression True for suggestions this viewer may see (NULL-safe)."""
    from models.suggestion import Suggestion
    if viewer is not None and viewer.is_admin:
        return None
    visible = or_(Suggestion.is_hidden == False, Suggestion.is_hidden.is_(None))  # noqa: E712
    if viewer is not None:
        visible = or_(visible, Suggestion.user_id == viewer.id)
    return visible


def filter_posts_visible(q, viewer=None):
    """Apply the post-visibility filter to a Post query (admins see all)."""
    expr = sql_post_visible(viewer)
    return q if expr is None else q.filter(expr)


def filter_suggestions_visible(q, viewer=None):
    """Apply the suggestion-visibility filter to a Suggestion query (admins see all)."""
    expr = sql_suggestion_visible(viewer)
    return q if expr is None else q.filter(expr)


# ── Avatar visibility ─────────────────────────────────────────────────────────

def avatar_url_for(user, viewer) -> "Optional[str]":
    """Return the avatar URL that *viewer* is allowed to see for *user*.

    Avatar follows the same rule as the name: never show it when the name
    is hidden.  Rules in priority order:

    1. No user or no avatar → None.
    2. Privileged viewer (admin, or viewer.id == user.id) → user.avatar_url.
    3. Name is hidden (_privacy_show_name is False) → None.
    4. User is globally anonymous (privacy_anonymous True; NULL = False) → None.
    5. Otherwise → user.avatar_url.
    """
    if user is None or not user.avatar_url:
        return None
    if viewer is not None and (viewer.is_admin or viewer.id == user.id):
        return user.avatar_url
    if not _privacy_show_name(user):
        return None
    anon = user.privacy_anonymous
    if anon is not None and bool(anon):
        return None
    return user.avatar_url


# ── Public profile helpers ────────────────────────────────────────────────────

def generate_public_id(db) -> str:
    """Return a unique 10-char lowercase hex string for a user's public_id.

    Retries up to 10 times to avoid collisions. Raises RuntimeError if
    all 10 attempts produce an already-taken id (astronomically unlikely).
    """
    for _ in range(10):
        candidate = secrets.token_hex(5)  # 10 lowercase hex chars
        if not db.query(User).filter(User.public_id == candidate).first():
            return candidate
    raise RuntimeError("Could not generate a unique public_id after 10 attempts")


def public_profile_visible(user) -> bool:
    """True only when all three conditions hold (NULL treated as permissive).

    - privacy_public_profile is not False  (NULL → True)
    - privacy_show_name is not False        (NULL → True)
    - privacy_anonymous is not True         (NULL → False)
    """
    pub = user.privacy_public_profile
    if pub is not None and not bool(pub):
        return False
    show = user.privacy_show_name
    if show is not None and not bool(show):
        return False
    anon = user.privacy_anonymous
    if anon is not None and bool(anon):
        return False
    return True


def public_id_for(user, viewer) -> Optional[str]:
    """Return user.public_id visible to *viewer*, or None.

    Rules:
      - None when user is None or public_id is falsy.
      - Always returned to the user themselves.
      - Returned to other viewers only when public_profile_visible(user).
      - Otherwise None.
    """
    if user is None:
        return None
    pid = user.public_id
    if not pid:
        return None
    # Owner always sees their own id.
    if viewer is not None and viewer.id == user.id:
        return pid
    if public_profile_visible(user):
        return pid
    return None
