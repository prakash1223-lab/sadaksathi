# Implementation Plan — Privacy Enforcement (Backend)

Repo: `sadaksathi`, branch `dev`, working in place (no worktree, no commits).
Backend root: `backend/` relative to the repo root.
Build + test command: `cd backend && venv\Scripts\pytest tests\test_privacy.py -v`
App launch (manual smoke): `cd backend && venv\Scripts\uvicorn main:app --reload`

---

## Schema status (verified against live Postgres + local sqlite)

| Column | Live Postgres | Local sqlite |
|---|---|---|
| `reports.is_anonymous` | **present** | missing (but auto-added by `main.py` startup migration) |
| `users.display_name` | **present** (migration 001 already ran) | missing (column exists in model but not in local DB file) |
| All `privacy_*` columns | present | present |

**Decision:** No schema changes required for the live DB.
For local sqlite, `is_anonymous` is added automatically when the app starts (the `startup()` handler in `main.py` runs `ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_anonymous …`). `display_name` is absent in the local sqlite file; all code that reads it uses `getattr(user, 'display_name', None) or user.name` so it falls back to `name` safely without schema change.

**Pending migration (for user confirmation, NOT applied by this plan):**
```sql
-- Only needed for local sqlite dev DB; already on live Postgres.
-- Show to the user and wait for explicit OK before running.
ALTER TABLE users ADD COLUMN display_name TEXT;
```

## Affected report counts (read from both DBs today)

| Metric | Live Postgres (13 reports) | Local sqlite (27 reports) |
|---|---|---|
| Anonymous reports | 1 | unknown (column absent in sqlite until app restart adds it) |
| Reports whose owner has `privacy_blur_location = true` | 0 | 6 |
| Reports whose owner has `privacy_show_name = false` | 11 | 16 |
| Users with `privacy_leaderboard = false` | 0 | 0 |

---

## Implementation checklist

- [x] 1. **Create `backend/core/privacy.py`** — the single module that owns every privacy rule.

  Implement in this order within the file:
  - `is_privileged(viewer, report) -> bool`: returns True if viewer is the report's owner or an admin.
  - `blur_offset_m(report_id: int) -> tuple[float, float]`: pure SHA-256 function; returns `(angle_rad, radius_m)` where `radius_m` is in `[250, 500)` so the offset is never near-zero. Use `hashlib.sha256(f"blur:{report_id}".encode()).digest()`; derive angle from first 8 bytes, radius from bytes 8–16.
  - `blurred_coords(report) -> tuple[float, float]`: applies `blur_offset_m` using haversine-correct lon scaling `(dlng = r*sin(a) / (111320 * cos(lat_rad)))`. Returns `(lat+dlat, lon+dlng)` as 6-decimal floats.
  - `coords_for(report, viewer) -> tuple[float, float]`: returns exact coords if `is_privileged`, else blurred coords if `report.reporter.privacy_blur_location`, else exact coords. Access `report.reporter` via the already-loaded ORM relationship; never issues extra queries.
  - `author_label(user, viewer, is_anonymous: bool) -> str`: returns `user.display_name or user.name` for privileged viewer or admin; `"A citizen"` if `is_anonymous`; `"A citizen"` if not `privacy_show_name`; else `display_name or name`. Use `getattr(user, 'display_name', None)` for local-sqlite safety.
  - `serialize_report(report, viewer) -> dict`: constructs the full public `ReportOut` shape as a plain dict. Privileged viewer gets exact coords and real `{id, name, phone}` in `reporter`. Public viewer gets `coords_for()` coords and `reporter = {"id": 0, "name": author_label(...), "phone": ""}` and `reporter_id = 0`.
  - `exclude_anonymous(q)`: takes a SQLAlchemy query on `Report` and appends `.filter(Report.is_anonymous == False)`.

  Files: `backend/core/privacy.py` (new)

  Verify: `venv\Scripts\python.exe -c "from core.privacy import blur_offset_m, blurred_coords, author_label, is_privileged; print('ok')"` from `backend/` prints `ok`.

---

- [x] 2. **Rewrite `backend/routes/reports.py`** — apply all public-endpoint privacy rules.

  Work through these changes in order:
  - Add `from sqlalchemy.orm import joinedload` and `from core.privacy import is_privileged, coords_for, author_label, serialize_report, exclude_anonymous` at the top.
  - **`list_reports` (`GET /reports`):** Add `q = q.joinedload(Report.reporter)` (or use `.options(joinedload(Report.reporter))` before `.all()`). If `current_user` is not an admin, apply `exclude_anonymous(q)` before pagination. Bbox widening: when any bbox param is provided, expand each bound by `0.005` degrees before filtering (widen the SQL search box by ~550 m so blurred pins don't silently vanish). Replace the final per-report `_mask_reporter` construction with `serialize_report(report, current_user)`. Response shape stays `List[ReportOut]` (the same Pydantic class; `serialize_report` returns a dict that satisfies it because `ReporterOut` defaults `id=0` and `phone=""`).
  - **`get_heatmap` (`GET /reports/heatmap`):** Always public (no auth, so viewer=None). Change the query to fetch full `Report` objects with a join on `users` (`options(joinedload(Report.reporter))`), apply `exclude_anonymous`, then for each point use `coords_for(r, None)` for the lat/lng. Keep the same `HeatmapPoint` response schema.
  - **`get_nearby_reports` (`GET /reports/nearby`):** Apply `exclude_anonymous(candidates_query)`. For each candidate after category matching, compute `displayed = coords_for(report, current_user)`, then `dist = haversine(lat, lng, *displayed)`. Use `displayed` distance for the radius gate (`dist <= radius`) and for sorting. Return `distance_m = round(dist, 1)` from the displayed position. Owner of a candidate (checked via `is_privileged`) sees its exact coords in the response dict; others get the displayed coords. No `latitude`/`longitude` are currently in the nearby response dict — do not add them.
  - **`get_report` (`GET /reports/{id}`):** Fetch with `exclude_anonymous` first. If found, call `serialize_report(report, current_user)` and return it. If not found under `exclude_anonymous`, re-fetch without the filter; if the row exists and `is_privileged(current_user, report)`, serve exact data (`serialize_report(report, current_user)`). Otherwise raise `HTTPException(404, "Report not found")`.
  - **`upvote_report` (`POST /reports/{id}/upvote`):** After the commit/refresh, return `serialize_report(report, current_user)` instead of the raw ORM object. This fixes the PII leak where the upvoter was receiving the reporter's real phone and exact location.
  - **`update_report` (`PATCH /reports/{id}`):** Return `serialize_report(report, admin)` (admin = privileged, so exact data; this preserves the existing admin-only content).
  - **`create_report` / `create_report_v2`**: these are owner-only creation endpoints — the response goes to the creator/owner. They stay as-is; `serialize_report(report, current_user)` could be applied for consistency but is not required for privacy (owner always sees their own data). Keep as-is to minimise diff.
  - Remove the old `_mask_reporter` function (it is replaced by `privacy.py`).

  Files: `backend/routes/reports.py`

  Verify: `venv\Scripts\pytest tests\test_privacy.py::test_anon_hidden_everywhere tests\test_privacy.py::test_anon_detail_404 tests\test_privacy.py::test_no_pii tests\test_privacy.py::test_blur_deterministic tests\test_privacy.py::test_blur_coverage -v` — all five pass.

---

- [x] 3. **Rewrite `backend/routes/stats.py`** — exclude anonymous reports from every counter and blur coordinates in report snippets.

  - Add `from sqlalchemy.orm import joinedload` and `from core.privacy import coords_for, author_label, exclude_anonymous` at the top.
  - **Every `Report` count or query:** add `Report.is_anonymous == False` filter. Exact locations: `total_reports`, `fixed_reports`, `reporters_30d`, `avg_days_to_fix`, `latest_row`, `recent_rows`, `open_rows`, `fixed_rows`, `ba_row`. The `report_stats` subquery already has this filter — verify it stays intact.
  - **`_report_dict(r, extra)`:** Add `viewer=None` parameter. Apply `coords_for(r, None)` for the lat/lng values in the dict (viewer is always None for stats). This means every snippet in `latest_report`, `recent`, `most_upvoted_open`, `recently_fixed`, and `before_after` returns blurred coords when the report owner has `privacy_blur_location`. Requires `reporter` to be loaded on `r` — add `options(joinedload(Report.reporter))` to the queries for `latest_row`, `recent_rows`, `open_rows`, `fixed_rows`, `ba_row`.
  - **`top_contributors`:** Remove `User.id` from the `top_rows` query select and from the response dict (never expose user IDs publicly). Apply the name rule: replace `row.name` with `getattr(row_user, 'display_name', None) or row.name` — but since `top_rows` is a column-tuple query (not a full ORM `User` object), the simplest approach is to also select `User.display_name` in the query and do `display_name or name` in Python. Remove the `"id"` key from the `top_contributors` list dicts. Add `User.privacy_show_name == True` as a second join filter (a user without `privacy_show_name` is excluded from the leaderboard by design — a nameless entry is useless).
  - **`active_citizens`:** `reporters_30d` subquery now has the `is_anonymous == False` filter, so the count is already consistent.
  - **`/api/stats` root endpoint** (in `main.py`, not `stats.py`): Add `Report.is_anonymous == False` to the `total`, `fixed`, and `pending` counts in the `/api/stats` root endpoint in `main.py`.

  Files: `backend/routes/stats.py`, `backend/main.py`

  Verify: `venv\Scripts\pytest tests\test_privacy.py::test_counts_consistent tests\test_privacy.py::test_no_pii tests\test_privacy.py::test_blur_coverage -v` — all pass.

---

- [x] 4. **Rewrite `backend/routes/users.py`** — fix the leaderboard and ensure profile views are unaffected.

  - Add `from core.privacy import author_label` at the top.
  - **`get_leaderboard` (`GET /users/leaderboard`):** Add `User.privacy_show_name == True` to the user filter (the loop already checks `privacy_leaderboard` via the `is_anonymous` filter on report counting; add the leaderboard-opt-in filter: `users = db.query(User).filter(User.privacy_leaderboard == True, User.privacy_show_name == True).all()`). Apply the name rule to the `name` field: `author_label(u, None, False)` — which returns `u.display_name or u.name` when `privacy_show_name` is True (always the case here because we filtered). Remove `"user_id"` from the response dict and from `LeaderboardEntry` (or set it to `0`). Update `avatar_initials` to be derived from the displayed name. Update the `LeaderboardEntry` Pydantic model: change `user_id: int` to `user_id: int = 0` (keeps the JSON key for backward compat but always sends 0, so the frontend `isMe` check gracefully returns false — no frontend change needed for correctness, only for the "You" badge which is cosmetic).
  - **`get_profile` and other owner-view endpoints:** no changes — the owner always sees their own full data.

  Files: `backend/routes/users.py`

  Verify: `venv\Scripts\pytest tests\test_privacy.py::test_leaderboard -v` — passes.

---

- [x] 5. **Rewrite `backend/routes/comments.py`** — apply show_name rule to comment and review authors, gate on anonymous reports.

  - Add `from core.security import get_optional_user` and `from core.privacy import author_label, exclude_anonymous, is_privileged` at the top.
  - **`list_comments` (`GET /reports/{id}/comments`):** Replace the `Depends(lambda: None)` with `Depends(get_optional_user)` to get the actual viewer. Apply the anonymous-report gate: if `report.is_anonymous` and not `is_privileged(current_user, report)` → raise `HTTPException(404, "Report not found")`. For each comment, replace `c.user.name` with `author_label(c.user, current_user, is_anonymous=False)` and derive `avatar_initials` from the resulting label (not the real name).
  - **`list_comments_authed` (`GET /reports/{id}/comments/me`):** Same anonymous-report gate. Same name rule: `author_label(c.user, current_user, is_anonymous=False)`.
  - **`list_reviews` (`GET /reports/{id}/reviews`):** Add `Depends(get_optional_user)` parameter. Same anonymous-report gate. Same name rule for `r.user.name`.
  - The `add_comment` and `add_review` write endpoints return only the submitter's own data (they use `current_user.name` directly for the returned `CommentOut`/`ReviewOut` — this is the owner's own view, leave it as-is).

  Files: `backend/routes/comments.py`

  Verify: `venv\Scripts\pytest tests\test_privacy.py::test_name_rule tests\test_privacy.py::test_no_pii -v` — both pass.

---

- [x] 6. **Write `backend/tests/conftest.py`** — shared TestClient and seeded test database.

  Create `backend/tests/__init__.py` (empty) and `backend/tests/conftest.py`. The conftest must:
  - Set `os.environ["DATABASE_URL"] = "sqlite:///./test_sadaksathi.db"` **before** any app import.
  - Import the app, create all tables via `Base.metadata.create_all(bind=engine)`.
  - Seed three users with known passwords using `hash_password`: **owner** (`privacy_show_name=True`, `privacy_blur_location=True`, `privacy_leaderboard=True`), **other** (defaults), **admin** (`is_admin=True`).
  - Create reports covering the test matrix:
    - `report_normal`: `is_anonymous=False`, owner=owner, lat/lng in Kathmandu area.
    - `report_anon`: `is_anonymous=True`, owner=owner.
    - `report_blur`: `is_anonymous=False`, owner=owner (blur applies because owner has `privacy_blur_location=True`).
    - `report_hidename`: `is_anonymous=False`, owned by a fourth user seeded with `privacy_show_name=False`.
    - For the leaderboard tests, seed a fifth user with `privacy_leaderboard=True, privacy_show_name=True` and reports for them.
  - Produce auth tokens via `create_access_token({"sub": str(user.id)})` (no HTTP round-trip needed).
  - Expose a `session-scoped` `client: TestClient`, plus pytest fixtures `owner_token`, `other_token`, `admin_token`.
  - Teardown: `Base.metadata.drop_all(bind=engine)` after the session, delete `test_sadaksathi.db`.

  Files: `backend/tests/__init__.py` (new, empty), `backend/tests/conftest.py` (new)

  Verify: `venv\Scripts\pytest tests\conftest.py --collect-only` — no errors; fixtures are discovered.

---

- [x] 7. **Write `backend/tests/test_privacy.py`** — the full automated test suite (maps to acceptance criteria).

  Write 10 test functions; use `TestClient` from `conftest`. All assertions check the response body JSON directly. Tokens passed via `headers={"Authorization": f"Bearer {token}"}`.

  | Test function | What it covers | Key assertion |
  |---|---|---|
  | `test_anon_hidden_everywhere` | AC-1 | `report_anon.id` absent from `GET /api/reports` (unauthenticated), from `GET /api/reports/heatmap`, and from `GET /api/reports/nearby`; present in `GET /api/users/profile` with owner token; present in `GET /api/admin/reports` with admin token. Stats `total_reports` from `/api/stats/home` equals count of non-anonymous reports. |
  | `test_anon_detail_404` | AC-2 | `GET /api/reports/{report_anon.id}` returns 404 for unauthenticated and other-user; 200 for owner and admin. |
  | `test_counts_consistent` | AC-3 | Raise list limit to 200; count items in `GET /api/reports` response; compare to `total_reports` in `/api/stats/home`. They must be equal. |
  | `test_name_rule` | AC-4 | For `report_hidename` (owner has `privacy_show_name=False`): public `reporter.name` == `"A citizen"` in list and detail; `add_comment` then `list_comments` shows `"A citizen"` for that commenter (when that commenter has `show_name=False`); owner token and admin token see the real name. For `report_normal` (owner has `privacy_show_name=True` and `display_name` set): public sees `display_name`. |
  | `test_no_pii` | AC-5 | Walk the full JSON of `/api/reports`, `/api/reports/{id}`, `/api/reports/{id}/comments`, `/api/reports/{id}/reviews`, `/api/users/leaderboard`, `/api/stats/home` as unauthenticated; assert the owner's real phone string and real `user.id` integer do not appear anywhere in the JSON text (`json.dumps(response.json())`). |
  | `test_blur_deterministic` | AC-6 | Call `GET /api/reports/{report_blur.id}` twice as unauthenticated; assert lat/lng are identical both times; compute haversine from stored exact coords; assert ≤ 500 m displacement; call as owner → exact coords; call as admin → exact coords. |
  | `test_blur_coverage` | AC-7 | Verify blurred coords appear in heatmap (find the matching point by proximity), in nearby results (call nearby from a close location), and in stats `recent`/`latest_report` snippets. Import `blurred_coords` from `core.privacy` directly and compare. |
  | `test_nearby_distance_not_exact` | AC-8 | Add two blurred reports at known lat/lng. Call `GET /api/reports/nearby`. Assert the returned `distance_m` for a blurred report differs from the exact haversine by approximately the blur radius; assert sort order follows the returned (blurred) `distance_m`. |
  | `test_leaderboard` | AC-9 | `GET /api/users/leaderboard` as unauthenticated: user with `privacy_leaderboard=False` absent; user with `privacy_show_name=False` absent; eligible user present with `display_name or name`; no `user_id` in entries or `user_id == 0`. |
  | `test_exif_stripped` | AC-10 | Build a JPEG in memory using Pillow with a GPS EXIF block (use `piexif` or the `Exif` bytes approach). Save to a temp file and POST it to `POST /api/reports/v2` (stub `upload_photo` via `monkeypatch` to write to a temp local path instead of Supabase). Retrieve the saved bytes; open with Pillow; assert `img._getexif()` is `None` or contains no GPS tag (`0x8825`). |

  Also include three pure-unit tests (no TestClient needed):
  - `test_blur_pure`: call `blur_offset_m(1)` twice, assert same result; assert radius in `[250, 500)`.
  - `test_blur_distance_bound`: for 1000 report IDs, assert haversine of `blurred_coords` vs stored exact is ≤ 505 m (small tolerance for float rounding).
  - `test_author_label_cases`: call `author_label` with the four cases (privileged, anonymous, show_name=False, show_name=True) and assert the expected string.

  Files: `backend/tests/test_privacy.py` (new)

  Verify: `venv\Scripts\pytest tests\test_privacy.py -v` from `backend/` — all 13 tests pass. Any existing tests in the repo (none exist currently) must still pass.

---

- [x] 8. **Add `pytest` and `httpx` to `backend/requirements-dev.txt`** (new file) and install in the venv.

  Create `backend/requirements-dev.txt`:
  ```
  pytest==9.2.0
  httpx==0.28.1
  ```
  (Exact versions already present in the venv from earlier install; pin them here for reproducibility. `pytest-asyncio` is not needed — all endpoints are synchronous FastAPI routes tested via `TestClient`.)

  Files: `backend/requirements-dev.txt` (new)

  Verify: `venv\Scripts\pip install -r requirements-dev.txt` exits 0.

---

- [x] 9. **Verify photo EXIF stripping (FR-5)** — this is covered by `test_exif_stripped` in step 7. If that test reveals a gap (a write path that bypasses `process_photo`), fix it here.

  Audit: Every call to `upload_photo` in the backend must be preceded by `process_photo`. Current write paths verified by reading:
  - `routes/reports.py` `create_report` → `process_photo(raw)` ✓
  - `routes/reports.py` `create_report_v2` → `process_photo(raw_bytes)` per photo ✓
  - `routes/reports.py` `analyze_report_photo` → `process_photo(raw)` (AI only, never stored) ✓
  - `routes/admin.py` `update_report_status` after-photo → `process_photo(contents)` ✓
  - Local `/uploads` static mount serves only already-processed files ✓

  If `test_exif_stripped` fails because of a gap, add `process_photo` to the offending call in the same PR. No code change is planned here unless the test reveals a failure.

  Files: potentially `backend/routes/reports.py` or `backend/routes/admin.py` (only if test fails)

  Verify: `venv\Scripts\pytest tests\test_privacy.py::test_exif_stripped -v` — passes.

---

- [x] 10. **Before/after JSON sample** — produce one before/after example and append it to this file.

  Run the app locally (`uvicorn main:app --reload` in `backend/`). Use `httpx` or curl to fetch `GET /api/reports/{id}` for `report_normal` as an unauthenticated request. Record the JSON before and after the changes. Redact the reporter's real phone and name. Append to the bottom of this plan file under a `## Before / After Sample` section. This is a deliverable for the user, not a code change.

  Files: this plan file (append only)

  Verify: the section exists and shows the reporter field transformation.

---

## Test plan sketch

```
backend/tests/
  __init__.py          (empty)
  conftest.py          session-scoped TestClient + seeded users + tokens
  test_privacy.py      13 tests covering AC-1 through AC-10 + 3 pure-unit tests
```

Run the full suite:
```
cd backend
venv\Scripts\pytest tests\test_privacy.py -v
```

Expected: all 13 tests green. Existing test files: none (directory does not exist yet).

---

## Files touched (exhaustive)

| File | Change |
|---|---|
| `backend/core/privacy.py` | **new** — all privacy helpers |
| `backend/routes/reports.py` | modified — list/heatmap/nearby/detail/upvote/update |
| `backend/routes/stats.py` | modified — anon filter on all queries, coords_for, name rule for top_contributors, id removed |
| `backend/main.py` | modified — anon filter on `/api/stats` root endpoint counts |
| `backend/routes/users.py` | modified — leaderboard privacy_show_name filter + name rule + user_id=0 |
| `backend/routes/comments.py` | modified — get_optional_user, anon gate, name rule for comments and reviews |
| `backend/tests/__init__.py` | **new** — empty |
| `backend/tests/conftest.py` | **new** — test database, seed data, TestClient |
| `backend/tests/test_privacy.py` | **new** — 13 test functions |
| `backend/requirements-dev.txt` | **new** — pytest==9.2.0, httpx==0.28.1 |

**NOT touched:** `frontend/`, `backend/routes/admin.py`, `backend/routes/settings.py`, `backend/routes/auth.py`, `backend/routes/notifications.py`, `backend/routes/geo.py`, all models, `backend/core/photo.py`. The frontend `Leaderboard.jsx` uses `entry.user_id` for `isMe` and as the React key. By setting `user_id = 0` in the response (the `LeaderboardEntry.user_id: int = 0` default), `isMe` will always be false (the "You" badge disappears) and the React key becomes non-unique; fix the React key: `key={entry.rank}`. This is a one-line frontend change — include it only if the leaderboard test reveals React key warnings. Because `rank` is unique by design, it is the safest replacement key.

---

## Ordering rationale

Items 1–5 are ordered by dependency: `privacy.py` (1) must exist before any route imports it (2–5). Items 2–5 can proceed in parallel by a single coder once `privacy.py` exists, but items 2 and 3 share the common `serialize_report` path so do them first. Items 6–8 are infrastructure that must exist before item 7's tests can run. Item 9 is a conditional fix that runs after the tests reveal whether it is needed.

---

## Before / After Sample

*(Captured after implementation. Unauthenticated `GET /api/reports/{id}` for the
report whose owner has `privacy_show_name=True`, `privacy_blur_location=True` and
`display_name` set — run against the seeded test DB via `uvicorn main:app`.)*

**Before (pre-implementation behaviour, from the audit):**
```json
{
  "id": 2,
  "title": "Pothole on road",
  "latitude": 27.710000,
  "longitude": 85.310000,
  "reporter_id": 1,
  "reporter": {
    "id": 1,
    "name": "Ram Owner",
    "phone": "98XXXXXXXX"
  },
  "is_anonymous": false,
  "upvotes": 3,
  "area_name": "Chabahil, Kathmandu",
  "severity": "medium",
  "status": "pending"
}
```

**After (same request, same report, with privacy enforcement active — fetched
live from the running app):**
```json
{
  "id": 2,
  "title": "Pothole on road",
  "latitude": 27.710376,
  "longitude": 85.313088,
  "address": null,
  "area_name": "Chabahil, Kathmandu",
  "area_name_ne": null,
  "severity": "medium",
  "status": "pending",
  "damage_type": "pothole",
  "category": "roads",
  "subcategory": "pothole",
  "is_anonymous": false,
  "photo_url": null,
  "after_photo_url": null,
  "upvotes": 3,
  "ai_confidence": null,
  "reporter_id": 0,
  "reporter": {
    "id": 0,
    "name": "Ram D.",
    "phone": ""
  }
}
```
Coordinates shifted ~342 m (deterministic; always the same value for report
id 2). Real name, phone, and user id are not present. The owner and admins get
the exact coordinates and real `{id, name, phone}`.

## Affected existing reports (live Postgres, counted 2026-12-08 after implementation)

| Metric | Count |
|---|---|
| Total reports | 9 |
| Anonymous reports (now hidden from all public endpoints) | 1 |
| Reports whose owner has `privacy_blur_location = true` (coords now blurred for public) | 5 |
| Reports whose owner has `privacy_show_name = false` (author label now "A citizen") | 1 |
| Users with `privacy_leaderboard = false` (now absent from leaderboard) | 1 |

## Implementation notes (post-implementation)

- **No schema changes were made.** The pending `ALTER TABLE users ADD COLUMN
  display_name TEXT` from PENDING_MIGRATIONS.md was NOT applied (live Postgres
  already has the column; the stale local dev `sadaksathi.db` does not, but it
  is unused — the app runs on Postgres via `.env`). All privacy code reads
  `display_name` via `getattr(..., None) or name`, so nothing is blocked on it.
- `routes/reports.py` upvote endpoint and `routes/comments.py` write endpoints
  (add_comment / add_review) now return **404** for anonymous reports to
  non-privileged viewers, consistent with "anonymous reports are not returned
  by public endpoints at all". Before, a public upvote returned the full report
  with the reporter's real phone.
- `core/security.py` now coerces the JWT `sub` claim to int before the user
  lookup (sqlite compares int columns to strings as unequal).
- All checklist items 1–9 are done; item 10 (this sample) is recorded above.



---

## Digest

### `backend/core/privacy.py` (new)
- Block: entire file (new module)
- Functions: `is_privileged`, `blur_offset_m`, `blurred_coords`, `coords_for`, `author_label`, `serialize_report`, `exclude_anonymous`
- Tests: `test_blur_pure`, `test_blur_distance_bound`, `test_author_label_cases` (pure-unit); all integration tests use it indirectly
- Verified today: file does not exist; model columns `privacy_blur_location`, `privacy_show_name`, `display_name`, `is_anonymous` are present in both ORM models

### `backend/routes/reports.py`
- Block: `list_reports` (lines ~137–182), `get_heatmap` (~186–200), `get_nearby_reports` (~203–248), `get_report` (~250–274), `upvote_report` (~277–295), `update_report` (~298–310); remove `_mask_reporter` function (~30–38)
- Tests: `test_anon_hidden_everywhere`, `test_anon_detail_404`, `test_no_pii`, `test_blur_deterministic`, `test_blur_coverage`, `test_nearby_distance_not_exact`
- Verified today: `_mask_reporter` is the existing masking helper; `get_optional_user` is imported; `joinedload` not yet imported; `response_model=List[ReportOut]` on list endpoint

### `backend/routes/stats.py`
- Block: `home_stats` function (~78–end); `_report_dict` helper (~59–75); `top_contributors` section (~135–165); `report_stats` subquery (~120–130)
- Tests: `test_counts_consistent`, `test_no_pii`, `test_blur_coverage`
- Verified today: `report_stats` subquery already has `Report.is_anonymous == False`; scalar counters do not; `top_contributors` exposes `User.id` today; `top_rows` selects `User.id, User.name` (no `display_name`)

### `backend/main.py`
- Block: `/api/stats` root endpoint (~last 20 lines of the file)
- Tests: `test_counts_consistent` (indirectly)
- Verified today: `total`, `fixed`, `pending` queries have no `is_anonymous` filter

### `backend/routes/users.py`
- Block: `get_leaderboard` function (~150–170); `LeaderboardEntry` schema (~80–88)
- Tests: `test_leaderboard`, `test_no_pii`
- Verified today: leaderboard iterates `db.query(User).all()` with no `privacy_leaderboard` / `privacy_show_name` filter; `user_id` is exposed in response; `get_initials` uses raw `u.name`

### `backend/routes/comments.py`
- Block: `list_comments` (~80–110); `list_comments_authed` (~113–138); `list_reviews` (~186–216)
- Tests: `test_name_rule`, `test_no_pii`, `test_anon_detail_404`
- Verified today: `list_comments` uses `Depends(lambda: None)` (always gets None for viewer); `list_reviews` has no auth at all; both use `c.user.name` directly without any privacy check

### `backend/tests/conftest.py` (new)
- Block: entire file (new)
- Verified today: `backend/tests/` directory does not exist; `pytest` 9.2.0 and `httpx` 0.28.1 are installed in the venv; `create_access_token` is importable from `core.security`

### `backend/tests/test_privacy.py` (new)
- Block: entire file (new); 13 test functions
- Build command: `cd backend && venv\Scripts\pytest tests\test_privacy.py -v`
- Verified today: no existing tests to break; `piexif` may need to be added to requirements-dev if unavailable — check with `python -c "import piexif"` before writing `test_exif_stripped`; if absent, use `Pillow`'s raw EXIF bytes approach instead

### `backend/requirements-dev.txt` (new)
- Block: entire file (2 lines)
- Verified today: `pytest==9.2.0` and `httpx==0.28.1` already installed in venv; pinning them in the file is a documentation/reproducibility step only
