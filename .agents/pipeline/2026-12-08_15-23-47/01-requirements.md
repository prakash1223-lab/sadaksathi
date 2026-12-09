# Requirements — Enforce Privacy Settings on the Backend

Author: requirements phase, pipeline 2026-12-08_15-23-47
Repo: `sadaksathi` (FastAPI + SQLAlchemy backend, React frontend), branch `dev` (do not switch/merge/push to main).
Source of truth: user request of 2026-12-08 plus `.agents/tasks/privacy-audit.md`.

## Summary

The Settings page exposes four privacy controls (`privacy_anonymous`, `privacy_show_name`, `privacy_blur_location`, `privacy_leaderboard`) that the backend mostly does not honor. Per the audit: anonymous reports are still returned by public endpoints, author identity ignores `privacy_show_name`/`display_name`, location blur is not implemented at all, and the leaderboard leaks `User.name` without checking `privacy_leaderboard` in `users.py` (only `stats.py` filters it).

The task is to enforce these rules on every **public** endpoint — any request that is not from the report's owner or an admin — while owners and admins always see full data. "Public" endpoints in the current codebase: `GET /reports` (list), `GET /reports/heatmap`, `GET /reports/nearby` (also the duplicate check), `GET /reports/{id}` (detail), `GET /reports/{id}/comments`, `GET /reports/{id}/reviews`, `GET /stats/home`, `GET /users/leaderboard`. Owner/admin views (`GET /users/profile`, `GET /admin/*`, `GET /settings/export`, `GET /settings/contributions`) must remain unchanged in content.

## Current-state facts (verified)

- `_mask_reporter` in `backend/routes/reports.py` masks name/id for anonymous reports but the reports are still listed publicly; `ReportOut` includes `reporter` with `phone` (currently the real phone for non-anonymous reports) and `reporter_id`.
- `ReportOut`/`ReporterOut` return `latitude`/`longitude` verbatim everywhere.
- `GET /users/leaderboard` iterates all users with no `privacy_leaderboard` filter and no `display_name`/show-name rule; `GET /stats/home` `top_contributors` already filters `privacy_leaderboard` but returns raw `User.name`.
- Comments/reviews (`comments.py`) return `UserMinOut {name, avatar_initials}` with no privacy filtering.
- `GET /stats/home` counts `total_reports`/`fixed_reports`/`recent`/`most_upvoted_open`/`recently_fixed`/`latest_report` including anonymous reports.
- No share-link endpoint exists (searched all routes). "Share" is frontend-only (copy URL).
- EXIF stripping exists in `backend/core/photo.py` (re-save as JPEG without EXIF) — must be verified, not assumed.
- **Schema drift:** `backend/sadaksathi.db` (local) is missing `reports.is_anonymous` and `users.display_name`, though the models define them. `PENDING_MIGRATIONS.md` shows the `display_name` SQL has not been run. Any schema change requires SQL shown to the user and explicit OK before applying (hard constraint from the request).

## Functional Requirements

### FR-1. Anonymous reports hidden from public endpoints
- FR-1.1: Reports with `is_anonymous = true` are excluded from all public responses: list, heatmap, nearby/duplicate check, stats (counters, recent, most-upvoted, recently-fixed, before/after, latest), search if any, and detail (public detail of an anonymous report returns 404).
- FR-1.2: The owner sees their own anonymous reports in "My reports" (owner views: `users/profile`, `settings/contributions`, `settings/export`); admins see them in `admin/reports` and `admin/export`.
- FR-1.3: Public counters (`total_reports`, `fixed_reports`, `active_citizens`, etc.) must equal what the public can actually see (recompute excluding anonymous reports).
- FR-1.4: Anonymous reports are excluded from public leaderboard/impact scoring (already done in both leaderboard paths; verify).

### FR-2. Author identity (show_name)
- FR-2.1: The author label on every public response is: `display_name` if set, else `name`, **only if** `privacy_show_name = true`; otherwise the literal string `"A citizen"`. For anonymous reports the label is also hidden (anonymous implies no name, per audit).
- FR-2.2: Public responses never contain phone, email, or user id of the author. `ReporterOut.phone` and `reporter_id` (real) must not leave the server for public viewers. Applies to: report list, detail, comments, reviews, leaderboard, stats top_contributors.
- FR-2.3: Owner and admin viewers always see the real identity (name and, where already exposed, their own phone).

### FR-3. Approximate location (blur_location)
- FR-3.1: When the owner's `privacy_blur_location = true`, public responses return coordinates displaced by a **deterministic offset of at most ~500 m, seeded by the report id**. Same report ⇒ same displayed position on every request; never random per request.
- FR-3.2: Owner and admins always see exact coordinates.
- FR-3.3: Applied everywhere coordinates leave the server publicly: list, detail, heatmap, nearby/duplicate-check, stats (`latest_report`, `recent`, `most_upvoted_open`, `recently_fixed`, `before_after`). Area names (`area_name`, `area_name_ne`, `address`) are unchanged.
- FR-3.4: Public endpoints must not sort or filter results by exact distance when any candidate report is blurred — distance-based ordering/filtering (e.g. `nearby`'s haversine sort, `distance_m` values) must use blurred coordinates or not be exposed. `distance_m` returned publicly must be computed from the blurred position (or omitted).
- FR-3.5: The bbox filter in `GET /reports` must still work: filtering happens on exact coordinates server-side, but the response exposes blurred coordinates. (Edge: a blurred point may fall outside the requested bbox; acceptable — widening the query bbox by 500 m is the preferred mitigation so no visible report disappears from the map.)

### FR-4. Leaderboard
- FR-4.1: `GET /users/leaderboard` includes only users with `privacy_leaderboard = true`, using the FR-2 name rule (display_name/name only if `privacy_show_name`, else exclude or label "A citizen"; since a leaderboard entry without a name is useless, users with `privacy_show_name = false` are excluded from the leaderboard).
- FR-4.2: `stats/home` `top_contributors` follows the same rules (already filters `privacy_leaderboard`; add name rule and id removal).

### FR-5. Photos / EXIF
- FR-5.1: Verify (with a test, not by reading code) that every photo served publicly has no EXIF/GPS metadata; fix any gap in the upload path. Confirm `process_photo` is the only write path for photos.

### FR-6. Tests and deliverables
- FR-6.1: Automated tests (pytest preferred; FastAPI TestClient) covering each rule on each endpoint with three users: owner, another normal user, admin. Anonymous/unauthenticated also covered (public = unauthenticated or non-owner).
- FR-6.2: Before/after sample JSON for one report, personal data redacted.
- FR-6.3: Counts of affected existing reports: anonymous reports, and reports whose owner has blur on (see "known counts" below).
- FR-6.4: Local run of the app plus full test suite; list of changed files; no commit until user confirms.
- FR-6.5: No database schema change without showing SQL first and waiting for explicit OK. The local sqlite DB already needs `reports.is_anonymous` and `users.display_name` (see Assumptions).

## Non-Functional Requirements

- NFR-1: Blur offsets must be reproducible across process restarts (pure function of report id; no RNG state, no time).
- NFR-2: No significant latency regression on hot public endpoints (`/reports`, `/heatmap`, `/stats/home`); privacy filtering should be SQL-side (joins on `users.privacy_*`) rather than N+1 Python loops where feasible.
- NFR-3: Public API shape stays backward-compatible for existing frontend consumers (fields may be removed only if they leak personal data, e.g. `reporter.phone`; the frontend currently does not rely on reporter phone — verify).
- NFR-4: All work on the `dev` branch; no merges/pushes to main.

## Acceptance Criteria

1. **AC-1 (anon hidden, list):** With reports from 3 seeded users (owner, other, admin), an anonymous report by the owner does not appear in `GET /reports` for (a) unauthenticated, (b) the other user, (c) the admin's public-token-less call — but does appear for the owner via the owner's "My reports" view and in `GET /admin/reports` for the admin.
2. **AC-2 (anon 404 detail):** `GET /reports/{id}` for an anonymous report returns 404 for unauthenticated and non-owner users, 200 with data for the owner and an admin.
3. **AC-3 (anon counts):** `GET /stats/home`'s `total_reports` (and every derived count/list) excludes anonymous reports for public callers, and equals the count of reports visible in `GET /reports` (unpaginated comparison with limit raised appropriately or via count query).
4. **AC-4 (name rule):** For a report whose owner has `privacy_show_name = false`, `reporter.name` is exactly `"A citizen"` in list, detail, comments, and reviews for public viewers; with `privacy_show_name = true` and `display_name` set, the label equals `display_name`; owner/admin see the real name.
5. **AC-5 (no PII):** No public response (list, detail, comments, reviews, leaderboard, stats, nearby) contains the author's real phone, email, or non-zero `reporter_id`/`user_id`. Verified by asserting the literal values do not appear anywhere in the JSON.
6. **AC-6 (blur determinism):** For a report whose owner has `privacy_blur_location = true`, two public requests (different sessions/IPs) return identical latitude/longitude; both differ from the stored exact coordinates by no more than ~500 m; owner and admin receive the exact stored coordinates.
7. **AC-7 (blur coverage):** Blurred coordinates (not exact) appear in heatmap points, `nearby` results, and every stats report snippet for the affected report. `distance_m` in `nearby`, if returned publicly, is computed from the blurred position.
8. **AC-8 (no exact-distance leak):** Public results are never ordered such that exact distance is inferable — e.g. the `nearby` endpoint's sort key for a blurred report is the blurred distance, and bbox-filtered lists don't reveal exact position via inclusion/exclusion at fine granularity (bbox widened per FR-3.5).
9. **AC-9 (leaderboard):** `GET /users/leaderboard` excludes a user with `privacy_leaderboard = false` and a user with `privacy_show_name = false`; includes a `privacy_leaderboard = true` + `privacy_show_name = true` user with their `display_name` (or `name`), and contains no phone/email/user ids in the public shape.
10. **AC-10 (EXIF):** A test uploads a JPEG with EXIF GPS data, fetches the stored/served photo, and asserts no EXIF/GPS tags are present.
11. **AC-11 (tests green):** The new test suite passes locally against a seeded test database with the three users and reports covering every privacy combination (anonymous×show_name×blur×leaderboard). Existing tests (if any) still pass.
12. **AC-12 (deliverables):** Before/after sample JSON for one report (redacted), affected-report counts, changed-file list, and (if any) proposed SQL are all presented to the user before any commit; nothing is committed and no schema change applied without explicit user OK.

## Known counts (local dev DB, 27 reports, 4 users)

- Reports whose owner has `privacy_blur_location = 1`: **6**
- Reports whose owner has `privacy_show_name = 0`: **16**
- Users with `privacy_leaderboard = 0`: **0**
- Anonymous reports: **unknown** — the local `sadaksathi.db` lacks the `reports.is_anonymous` column (schema drift vs. the model). Count requires the pending migration; the count itself does not modify data and may be obtained read-only after adding the column, but the column addition is a schema change → SQL must be shown to the user first.

## Assumptions

- A1: "Search" endpoint = the public list with filters (severity/status/bbox) in `GET /reports`; `geo/search` is a geocoding proxy with no personal data. "Share links" = no backend endpoint exists today; the rule is that any future share/feed endpoint must go through the same public-serialization layer (requirement is stated as a constraint on that shared layer, not as new endpoints).
- A2: The unauthenticated user is the strictest "public" viewer; an authenticated non-owner non-admin is treated identically. The `nearby` endpoint requires auth today, so "another normal user" is its public proxy.
- A3: `reporter.phone` may be dropped from the public `ReporterOut` shape; the frontend map/list does not render reporter phone (verify during design).
- A4: The admin's own use of public endpoints (e.g. an admin browsing the map) sees admin data (exact, all reports) — admins are never "public".
- A5: `display_name` is pending in the local DB; until the migration is approved, `display_name` falls back to `name` (NULL-safe).
- A6: "My reports" for the owner is the authenticated owner view (`users/profile` reports list / `settings` endpoints), which must continue to include anonymous reports with full data.
- A7: Blur offset cap ~500 m interpreted as up to ±0.0045° latitude / equivalent longitude at Kathmandu latitude (~27.7°N), magnitude bounded by 500 m ground distance.

## Out of Scope

- Frontend changes beyond what is needed to tolerate removed fields (the UI already shows the right toggles and warnings).
- New share-link or feed endpoints (only the shared public-serialization contract for them is in scope).
- Any database schema change beyond presenting SQL for approval (applying it is a user-gated follow-up).
- Changes to auth, rate limiting, notifications, or admin workflow logic.
- Committing, merging, or pushing anything.
