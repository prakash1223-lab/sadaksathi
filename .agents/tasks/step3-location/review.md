# Step 3 Location — Code Review

**Commits reviewed:** `a741013` (feat) + `88b806f` (fix)  
**Branch:** `dev`  
**Verdict:** APPROVED

---

## Evidence Summary

### Backend

**`backend/routes/geo.py`**
- `GET /api/geo/reverse` registered under prefix `/api` via `geo_router` in `main.py` (confirmed line 68 of `main.py`).
- `@user_limiter.limit("30/minute")` applied before the dependency — correct key function uses Bearer JWT, falls back to IP.
- `run_in_threadpool(reverse_geocode, lat, lng)` correctly offloads the blocking Nominatim call.
- In-memory cache keyed on `(round(lat, 4), round(lng, 4))` — per-process, no cross-request race (Python GIL protects the dict write in async context here). Single-worker Render deployment makes this safe.
- Returns `{"area_name": ..., "area_name_ne": ...}` exactly as specified.
- `reverse_geocode()` in `core/geocode.py` enforces 1 req/sec between its two Nominatim calls via `time.sleep(1)`. Cache prevents repeated Nominatim calls for the same 4-decimal coordinate.

**`backend/routes/reports.py` — `/nearby`**
- Placed at line 161; `/{report_id}` is at line 233 — correct ordering prevents the path parameter from swallowing `/nearby`.
- `@user_limiter.limit("60/minute")` applied.
- Bounding-box SQL prefilter uses correct lat/lng delta calculation (metres ÷ 111320, with cosine correction for longitude).
- Haversine post-filter with correct formula; `dist <= radius` check applied.
- Returns up to 3 results sorted nearest-first via `results.sort` + `results[:3]`.
- All required fields present: `id, category, subcategory, area_name, photo_url, upvote_count, created_at` (ISO via `.isoformat()`), `distance_m` (1 d.p. via `round(dist, 1)`), `already_upvoted` (DB query on `Upvote` model), `is_own` (`report.reporter_id == current_user.id`).
- `matches_category`: `report.category is not None` path for new reports; `LEGACY_TYPE_MAP[damage_type][0] == category` path for old reports — correct use of tuple indexing.
- `Upvote` import moved to module level (removed local import) — no regression.

### Frontend

**`frontend/src/api/geo.js`** — `reverseGeocode({lat, lng})` calls `GET /geo/reverse` via shared axios instance. ✓

**`frontend/src/api/reports.js`** — `getNearbyReports({lat, lng, category, radius=50})` calls `GET /reports/nearby`. ✓

**`frontend/src/contexts/ReportWizardContext.jsx`**
- Step-3 state: `lat, lng, accuracy, area_name, area_name_ne, landmark` added.
- `setLocation({ lat, lng, accuracy, area_name, area_name_ne })` and `setLandmark(str)` exposed.
- `resetWizard` clears all six fields. ✓

**`frontend/src/pages/report-v2/i18n.js`**
All 16 required step-3 keys present with both `en` and `np` values: `dragMapHint, findingPlace, gpsAccuracy, landmark, landmarkOptional, landmarkPlaceholder, alreadyReported, sameIssueUpvote, itsDifferent, viewReport, seeMoreNearby, nextReview, couldNotGetLocation, valleyWarning, step4ComingNext, upvoteAdded`. ✓

**`frontend/src/pages/report-v2/MapPanel.jsx`** (current state after fix commit)
- Lazy-loaded via `lazy(() => import('./MapPanel'))` in Step3Location. ✓
- `leaflet/dist/leaflet.css` imported at the top of the lazy chunk. ✓
- `react-leaflet` `MapContainer`, `TileLayer` (OpenStreetMap), `Circle` (accuracy). ✓
- Fixed-center SVG pin with `pointer-events-none`, positioned at `translate(-50%, -100%)`. ✓
- `dragHint` prop wired through (fix commit `88b806f`); chip renders `{dragHint}`. ✓
- Locate button: `w-11 h-11` + `minWidth/minHeight: 44` — 44 px touch target met. ✓
- `MapEventHandler` fires `onMoveEnd([lat, lng])` on `moveend`. ✓
- `RecenterMap` guards against repeated `setView` by comparing against `prevCenter` ref. ✓

**`frontend/src/pages/report-v2/Step3Location.jsx`**
- Map container `height: 40vh`. ✓
- `Suspense` fallback while lazy map loads. ✓
- GPS on mount: `enableHighAccuracy: true, timeout: 10000`. ✓
- Fallback to `KATHMANDU [27.7172, 85.3240]` on GPS failure. ✓
- GPS error amber banner with dismiss (`gpsErrorDismissed`). ✓
- Valley bounds check `{latMin: 27.55, latMax: 27.85, lngMin: 85.15, lngMax: 85.55}` — matches spec. Amber warning dismissible. ✓
- 800 ms debounce on `moveend` via `debounceRef` / `clearTimeout`. ✓
- "Finding place…" shown while `findingPlace === true`. ✓
- Landmark input: `maxLength={120}`, `min-h-[44px]`. ✓
- Duplicate card: `border-2 border-sadak-marigold`; photo thumbnail; heading with distance; subcategory/upvotes/timeAgo line. ✓
- `canOnlyView = already_upvoted || is_own` → "View report" button; otherwise "Same issue: upvote" + "It's different". ✓
- Upvote path: calls `upvoteReport`, then `resetWizard()`, then fires `global-toast` with `upvoteAdded` string, then `navigate(/reports/:id)`. ✓
- "See N more nearby" link expands extra cards. ✓
- Footer Next button disabled when `!locationSet`. ✓
- `handleNext` calls `setLocation` + `saveLandmark` before `navigate('/report/v2/review')`. ✓
- Back → `/report/v2/details`. ✓
- Close → `setShowDiscard(true)` → `DiscardDialog`. ✓

**`frontend/src/pages/report-v2/Step4Placeholder.jsx`**
- `WizardHeader step={4}` with `ariaLabel="Step 4 of 4"`. ✓
- Renders `tr('step4ComingNext', lang)`. ✓

**`frontend/src/App.jsx`**
- `location` route uses `Step3Location`. ✓
- `review` route added with `Step4Placeholder`. ✓
- `/report/new` (`ReportForm.jsx`) untouched — confirmed by `git diff` showing no changes. ✓

**`frontend/src/pages/report-v2/index.js`**
- Exports `Step3Location` and `Step4Placeholder`. ✓

### Build Evidence
- `a741013`: "npm run build completed successfully (3132 modules, no errors)"
- `88b806f`: "npm run build -- exit 0 (3132 modules, no errors)"

---

## Findings

No blockers identified.
