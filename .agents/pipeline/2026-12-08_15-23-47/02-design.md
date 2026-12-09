# Technical Design — Enforce Privacy Settings on the Backend
Pipeline: 2026-12-08_15-23-47 · Branch: `dev` (no merges/pushes; nothing committed without user OK)

## Stack (locked)
Python 3.11 / FastAPI / SQLAlchemy 2 / Pydantic v2 / slowapi, SQLite for tests, PostgreSQL (Supabase) in dev/prod. Photos: Pillow (`process_photo`) → Supabase storage. No new dependencies except `pytest` (dev-only) in `backend/requirements.txt` (or a `requirements-dev.txt`).

## Overview
All privacy enforcement is centralized in one new module, `backend/core/privacy.py`, and one serializer, `serialize_report()` in `backend/routes/reports.py` (moved to `core/privacy.py` to be importable by stats/comments). Every endpoint that returns report data or user identity goes through it. The rule set: (1) anonymous reports are filtered out of every public query and 404 on public detail; (2) author labels follow display_name → name → "A citizen" gated by `privacy_show_name`, and ids/phone/email never leave for public viewers; (3) coordinates are blurred by a deterministic, id-seeded offset (≤500 m) whenever the report owner has `privacy_blur_location`, and all public distance math uses blurred positions; (4) leaderboard requires `privacy_leaderboard` AND `privacy_show_name`; (5) EXIF stripping is verified by test (already the case in `core/photo.py`). "Public" is decided per report, per request: viewer is public for a report when the viewer is neither the report's owner nor an admin.

No database schema change is required by the code. The models already define `reports.is_anonymous` and `users.display_name`; the live Postgres already has `is_anonymous` (stats.py filters on it). `users.display_name` is pending on Postgres (PENDING_MIGRATIONS.md) — the SQL will be presented to the user for approval and is NOT applied by this work:

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;
```

Until approved, `display_name` reads are NULL-safe (falls back to `name`).

## New module: `backend/core/privacy.py`
All helpers are pure (DB-session-free) except where noted. This is the single place privacy rules live; future share/feed endpoints call these same functions (satisfies the "any future feed" clause without new endpoints).

### Viewer classification
```python
def is_privileged(viewer, report) -> bool:
    """True if viewer is the report's owner or an admin (exact data allowed)."""
    return bool(viewer and (viewer.is_admin or viewer.id == report.reporter_id))
```

### Deterministic blur (FR-3, NFR-1)
```python
import hashlib, math

def blur_offset_m(report_id: int) -> tuple[float, float]:
    """Deterministic (angle_rad, radius_m) for a report id.
    radius in [250, 500) m — floor avoids near-zero offsets that would
    effectively publish the true position."""
    h = hashlib.sha256(f"blur:{report_id}".encode()).digest()
    a = int.from_bytes(h[:8], "big") / 2**64      # [0,1)
    r = 250 + 250 * (int.from_bytes(h[8:16], "big") / 2**64)
    return (2 * math.pi * a, r)

def blurred_coords(report) -> tuple[float, float]:
    angle, r = blur_offset_m(report.id)
    dlat = (r * math.cos(angle)) / 111_320.0
    dlng = (r * math.sin(angle)) / (111_320.0 * math.cos(math.radians(report.latitude)))
    return (report.latitude + dlat, report.longitude + dlng)
```
Pure function of report id + true latitude; no RNG state, no time; reproducible across restarts (NFR-1). Max displacement is 500 m (r < 500). Never applied to owner/admin responses.

### Author label (FR-2)
```python
def author_label(user, viewer, is_anonymous: bool) -> str:
    # viewer == the author (their own view) or admin -> real identity
    if viewer and (viewer.is_admin or viewer.id == user.id):
        return user.display_name or user.name
    if is_anonymous:
        return "A citizen"          # anonymous implies no name
    if not user.privacy_show_name:
        return "A citizen"
    return user.display_name or user.name
```

### Coordinates for a given viewer
```python
def coords_for(report, viewer) -> tuple[float, float]:
    if is_privileged(viewer, report):
        return report.latitude, report.longitude
    if report.reporter.privacy_blur_location:
        return blurred_coords(report)
    return report.latitude, report.longitude
```

### Public query filter (NFR-2, SQL-side)
```python
def exclude_anonymous(q):  # q: SQLAlchemy Query on Report
    return q.filter(Report.is_anonymous == False)
```
Applied to every public-facing Report query. Where the viewer is fixed (unauthenticated/stats/heatmap: always public) the filter is unconditional. For `get_optional_user` endpoints (list, detail, comments, reviews) anonymous reports are filtered/served per the viewer rules below — the common case is public, so the query itself excludes anonymous and detail re-fetches the row without the filter when the viewer turns out to be privileged (see Detail).

### Shared serializer
```python
def serialize_report(report, viewer) -> dict
```
Produces the `ReportOut` shape as a dict (returned directly; endpoints' `response_model` becomes the new pydantic models below). Branches:
- Privileged viewer: exact coords; `reporter = {id, name(display_name or name), phone}`; `reporter_id` real.
- Public viewer: `coords_for()` coordinates (rounded to 6 decimals); `reporter = {"name": author_label(report.reporter, viewer, report.is_anonymous), "id": 0, "phone": ""}`; `reporter_id = 0`.

Models change in `routes/reports.py`:
- `ReporterOut`: `id: int = 0`, `phone: str = ""`, `name: str` (defaults keep the public shape JSON-compatible with the current frontend, which reads only `reporter.name` — verified: MapView.jsx:202-204, 324-326; AdminDashboard uses its own admin schema).
- `ReportOut.reporter_id: int = 0` (public gets 0). Frontend uses `reporter_id` only for ownership checks (`ReportDetail.jsx:195,345,493,514`; `Profile.jsx:487`), which are true only for the owner, and the owner view returns the real id — no frontend breakage.

`upvote_report` (returns the raw ORM object through `ReportOut` today — a live leak of the report owner's name/phone and exact coordinates to any upvoter) and `create_report`/`create_report_v2` (owner view) are switched to `serialize_report(report, current_user)`. `update_report` (admin) → `serialize_report(report, admin)`.

## Endpoint-by-endpoint changes

All files: `backend/routes/reports.py`, `stats.py`, `users.py`, `comments.py`; plus new `backend/core/privacy.py`, `backend/tests/conftest.py`, `backend/tests/test_privacy.py`, and one small frontend fix `frontend/src/pages/Leaderboard.jsx` (tolerating a removed field).

### `GET /reports` (list) — reports.py
- Auth stays `get_optional_user`. Viewer admin → return everything (admin view, exact). Owner browsing sees their own anonymous reports among others (per-report branch in `serialize_report`).
- If viewer is not admin: apply `exclude_anonymous(q)` so anonymous reports never even paginate for the public. (An owner's own anonymous reports would be dropped here — acceptable: "My reports" is the profile/contributions endpoints, A6; the map list is a public surface. Alternative considered: per-row owner re-include; rejected as it forces loading all anonymous rows to check ownership for a marginal case.) Admin gets the unfiltered query.
- Bbox (FR-3.5): widen each side by 0.005° (~550 m) before the SQL `BETWEEN` filter (filter on exact coords server-side, return blurred). A blurred pin can therefore sit just outside the user's viewport — accepted per requirements.
- Serialization via `serialize_report`; use `joinedload(Report.reporter)` to avoid N+1 (NFR-2).

### `GET /reports/heatmap`
Unauthenticated by design → always public: `exclude_anonymous`, then for each point use `blurred_coords()` when `reporter.privacy_blur_location` (fetch via a join on `users`, selecting `User.privacy_blur_location` alongside lat/lng/severity — keep it one query). Admins who need exact density use admin views (A4; heatmap has no auth to branch on).

### `GET /reports/nearby` (duplicate check)
Requires auth, viewer is a normal user (public unless they own the candidate).
- Candidates query: add `exclude_anonymous`.
- For each candidate: compute the **displayed** position `coords_for(report, current_user)`; `distance_m = haversine(lat, lng, *displayed)`. Include only if displayed distance ≤ radius (a report whose blurred pin falls outside the radius is dropped rather than returned with a contradictory distance). Sort by displayed `distance_m`; return top 3. `is_own` stays (it tells only the viewer about the viewer).
- Owner of a candidate sees exact coordinates for that candidate; everyone else blurred where applicable.

### `GET /reports/{id}` (detail)
- Fetch with `exclude_anonymous` first; if found → public/owner-visible, serialize with viewer.
- If not found AND viewer is authenticated: re-fetch without the filter. If the row exists and `is_privileged(viewer, report)` → serve exact (owner/admin path for anonymous reports, AC-2). Otherwise → 404 `{"detail": "Report not found"}` (indistinguishable from a missing id; no existence oracle for anonymous ids beyond the privileged pair).
- Missing entirely → 404 (unchanged).

### `GET /reports/{id}/comments` and `/comments/me`, `GET /reports/{id}/reviews` — comments.py
- Replace the broken `Depends(lambda: None)` in `list_comments` with `Depends(get_optional_user)`; same for `list_reviews` (currently no auth at all).
- Report-gating identical to detail: anonymous report + not privileged → 404.
- `UserMinOut.name` for each comment/review author: `author_label(c.user, current_user, is_anonymous=False)` — a commenter's own comment shows their real name to themselves; commenters are never anonymous-flagged, so the `is_anonymous` argument is False. `avatar_initials` derived from the resulting label (so `"A citizen"` → `"AC"`, never the real initials).
- `is_mine` already viewer-scoped — unchanged.

### `GET /stats/home` — stats.py (public, no auth, always applies)
- Every Report query/count gains `Report.is_anonymous == False` (total_reports, fixed_reports, latest, recent, most_upvoted_open, recently_fixed, before_after, reporters_30d, avg_days_to_fix, and the per-user `report_stats` subquery already has it — verified).
- `_report_dict` gains a `viewer` (None) and calls `coords_for(r, None)` → blur whenever `r.reporter.privacy_blur_location` (joinedload reporter). This covers latest_report, recent, most_upvoted_open, recently_fixed, before_after.
- `top_contributors`: add `User.privacy_show_name == True` to the join filter (leaderboard already filtered), `name = display_name or name`, and drop the `id` field from the response (AC-5). Check frontend Home.jsx top-contributors usage for `id` during implementation; if used for a key, use the index or name.
- `active_citizens` derived from `reporters_30d` now excludes anonymous-report submitters (counters match what the public sees, FR-1.3).

### `GET /users/leaderboard` — users.py
- Keep the per-user Python loop (4 users; NFR-2 not binding here) but: `report_stats` query already excludes anonymous; add filter — user must have `privacy_leaderboard == True` AND `privacy_show_name == True` (FR-4.1: a nameless entry is useless, so show_name=false excludes).
- Entry shape: `rank, name (display_name or name), avatar_initials, total_reports, fixed, impact_score` — **`user_id` removed**. Frontend `Leaderboard.jsx:61,65` uses `entry.user_id` for `isMe` and the React key; the minimal frontend fix (in scope as "tolerate removed fields"): key on `entry.rank`, and `isMe` becomes false (or is derived server-side per-request only if the endpoint gains optional auth — out of scope; simplest is dropping the highlight).

### Photos / EXIF (FR-5)
Verified by reading: every write path (`reports.py` create/v2/analyze, `admin.py` after-photo) runs `process_photo()` (Pillow re-save with no `exif=`), so EXIF/GPS is stripped before upload; the local `/uploads` static mount serves only these processed files. No code change expected — AC-10 exists to prove it. If the test finds a gap, the fix is to route the offending call through `process_photo` in the same PR.

## Error handling
- 404 paths (detail/comments/reviews for hidden anonymous reports): intentional indistinguishable-from-missing response; logged at DEBUG (no log — logging would itself leak existence).
- `serialize_report` on a report whose `reporter` relationship is somehow NULL (FK is non-nullable, so unreachable): defensive `getattr` fallbacks, treat as anonymous/label "A citizen", blur off — recoverable, never 500.
- `blur_offset_m`: pure arithmetic, cannot fail.
- Stats/nearby queries: SQLAlchemy errors bubble as 500 via the framework (unchanged behavior), logged by uvicorn.
- Photo EXIF test failure is a test failure, not a runtime error path.
- All schema drift (missing `display_name` on live Postgres): reads are `display_name or name`; if the column is absent, `display_name` selects must not be added to SQL until the user approves the migration. The `author_label` Python path handles NULL. The one SQL-side use (`stats.py` top_contributors selects `User.name` only — keep it that way and resolve display_name in Python via the joinedload, so no query touches `display_name` before migration).

## External-input validation (unchanged inputs, restated)
- `lat/lng` (nearby, reports bbox): floats, lat ∈ [-90,90], lng ∈ [-180,180]; out of range → 422 by pydantic/FastAPI query validation. Radius default 50 m, positive float; radius ≤ 0 → 422 (`Query(..., gt=0)` added).
- `report_id`/`comment_id` path ints: non-int → 422; missing row → 404.
- No new request bodies are introduced.

## Invariant ownership
- "Anonymous reports are invisible publicly": owned by the **query layer** (SQL filter) + the detail-endpoint 404 fallback, because a Python-only filter would be bypassable by any future endpoint; the SQL filter is the shared chokepoint.
- "No PII/ids in public payloads": owned by `serialize_report` / `author_label` — the single serialization path; response_model field defaults (id=0, phone="") make accidental ORM passthrough impossible to leave unfiltered (the upvote bug shows why: raw ORM returns will be eliminated).
- "Deterministic blur": owned by `core/privacy.py` alone; no other module computes coordinates for public output.

## Tests — `backend/tests/`
`conftest.py`: set `os.environ["DATABASE_URL"] = "sqlite:///./test_sadaksathi.db"` **before** importing `core.config`; `Base.metadata.create_all(bind=engine)`; seed (via `hash_password`): owner, other, admin users, plus reports covering the matrix (anonymous × show_name × blur × leaderboard) across both the owner and other users; produce tokens via `POST /auth/login` (or `create_access_token({"sub": str(user.id)})`); `TestClient(app)`; rate limiters are in-memory and thresholds are high enough for the suite. Session-scoped fixture with per-test cleanup of only what the test created.

`test_privacy.py` (maps to ACs):
1. `test_anon_hidden_everywhere` — anonymous report absent from `/reports` (unauth, other-user, and admin's unauthenticated call), present in `users/profile` (owner) and `admin/reports`; heatmap has no point at its coords; not in nearby results; stats counts exclude it.
2. `test_anon_detail_404` — 404 unauth/other; 200 owner and admin (owner/admin get exact data).
3. `test_counts_consistent` — `total_reports` == number of rows in unpaginated public list query.
4. `test_name_rule` — "A citizen" for show_name=false in list/detail/comments/reviews; display_name when set and show_name=true; owner/admin see real name.
5. `test_no_pii` — walk the full JSON of every public response; assert real phone/email never appear; `reporter.id`/`reporter_id` are 0; no user ids in leaderboard/stats.
6. `test_blur_deterministic` — two public requests → identical coords; both within 500 m of stored; owner/admin get exact.
7. `test_blur_coverage` — heatmap point, nearby `distance_m`, stats snippets all use the blurred position (compare to `blurred_coords()` directly).
8. `test_nearby_distance_not_exact` — displayed `distance_m` differs from exact haversine by the blur offset; sort order follows displayed distance.
9. `test_leaderboard` — show_name=false user and privacy_leaderboard=false user excluded; eligible user appears with display_name.
10. `test_exif_stripped` — build a JPEG with `PIL` + a GPS EXIF block, POST it through `reports/v2` (Supabase upload stubbed/monkeypatched to a local file write), re-download, assert `Image._getexif()` is empty/has no GPS.
Unit-testable: `blur_offset_m`, `blurred_coords`, `author_label`, `is_privileged` (pure functions, no client needed). Integration: everything via TestClient.

## Deliverables produced at implementation time
- Before/after JSON for one report (redacted), saved to the run dir.
- Affected counts via read-only SQL against the live dev DB:
  `SELECT COUNT(*) FROM reports WHERE is_anonymous = true;`
  `SELECT COUNT(*) FROM reports r JOIN users u ON u.id = r.reporter_id WHERE u.privacy_blur_location = true;`
- Changed-file list; nothing committed; the `display_name` ALTER presented for approval and not run.

## Files touched (exhaustive)
New: `backend/core/privacy.py`, `backend/tests/conftest.py`, `backend/tests/test_privacy.py`, `backend/requirements-dev.txt` (pytest).
Modified: `backend/routes/reports.py`, `backend/routes/stats.py`, `backend/routes/users.py`, `backend/routes/comments.py`, `backend/requirements.txt` (nothing needed — httpx/pytest only in dev file), `frontend/src/pages/Leaderboard.jsx` (user_id removal), possibly `frontend/src/pages/Home.jsx` (top_contributors key) — verify during implementation.

## Out of scope
Schema migration execution, new share/feed endpoints, frontend redesign, auth/admin workflow changes, any commit/push.

## Review findings (revision 0 — no review file present)
No design-review.json exists in this run's directory at the time of writing; this is the initial design, not a revision. No findings to address.
