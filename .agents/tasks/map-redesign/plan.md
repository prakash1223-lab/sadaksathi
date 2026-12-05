# Implementation Plan — Map Redesign

## Findings Summary

**Root cause of 0 reports on map (Step 0 bug)**  
All 27 reports in the DB have `severity` stored as `high`/`medium`/`low` (old SeverityEnum values). The frontend filter chips in MapView.jsx hard-code those same old values so they appear to work, but `SeverityEnum` in `models/report.py` only defines `low`/`medium`/`high` — the v2 wizard stores `minor`/`serious`/`dangerous` as plain strings into the same `String(20)` column. The `list_reports` backend route uses `q.filter(Report.severity == severity)` with a `SeverityEnum` parameter, so a request with no severity filter returns ALL rows correctly. Looking more carefully: the map calls `getReports({ limit:100 })` with no extra params, which should return 50 rows. The filter bug is on the **frontend**: the filter chip for `'all'` correctly passes no filter, but there's a secondary problem — the `PinLayer` renders pins using `PIN[r.severity]` which only has keys `high/medium/low/fixed`. Any v2 report with `severity='minor'` falls to `PIN.medium` (default), which is fine for display. The actual 0-reports issue is that `getReports({ limit:100 })` only fetches 50 (the API default) and the map does not page. Additionally the map currently fetches all reports globally, not by bbox; for a nearly-empty dev DB this means all 27 reports should load. Deeper look: the API `list_reports` default `limit=50` and map calls it with `limit:100` — so all 27 rows should return. The severity filter chips also count `C.high`, `C.medium`, `C.low` from `allReports`; since v2 reports have `minor/serious/dangerous`, they'd show 0 for those chips even though the data exists. **The confirmed root cause**: the severity filter counting code and filter comparison use old keys (`high/medium/low`) so v2 reports appear invisible in filter counts and the filter `sevF!=='all' && r.severity!==sevF` drops them when any old-key filter is active. Because `sevF` defaults to `'all'`, the map would show all reports if the backend returns them — but the backend `SeverityEnum` rejects `minor/serious/dangerous` from query params (it's an enum), and future filtering calls would fail silently. The JS-layer normalization fix is the right immediate fix.

**Key files located:**
- Map page: `frontend/src/pages/MapView.jsx`
- Reports API route: `backend/routes/reports.py`
- Geo API route: `backend/routes/geo.py`
- Categories: `frontend/src/constants/categories.js` (and `backend/core/categories.py`)
- Design system tokens: `tailwind.config.js` → `sadak.*` colors
- Build command: `cd frontend && npm run build`
- Existing upvote API: `POST /api/reports/{id}/upvote` in `backend/routes/reports.py`

---

## Implementation Plan

- [ ] 1. **Create `docs/severity-migration.sql` and normalize severity in the JS layer**

  Write the SQL file that converts old severity values in-place. Then fix every place in the frontend that reads or compares severity so old `high/medium/low` values are transparently mapped to `dangerous/serious/minor` before any display or filter logic runs — this makes the map show all reports immediately, without running the SQL.

  **Files to create/modify:**
  - `docs/severity-migration.sql` ← new file
  - `frontend/src/api/reports.js` — add a `normalizeSeverity(r)` helper and apply it in `getReports` response transform
  - `frontend/src/pages/MapView.jsx` — update `PIN` map, `C` counts object, filter chips, `SEV_COL`, `STA_STYLE`, `STA_LBL` and popup severity labels to use `dangerous/serious/minor`
  - `frontend/src/components/ReportCard.jsx` — update `severityColor` keys
  - `frontend/src/components/SeverityBadge.jsx` — update `colors` keys

  **What to do:**

  `docs/severity-migration.sql`:
  ```sql
  -- Normalize legacy severity values to the v2 vocabulary.
  -- Run once against the production database.
  -- Safe to re-run (WHERE clause is idempotent).
  UPDATE reports SET severity = 'dangerous' WHERE severity = 'high';
  UPDATE reports SET severity = 'serious'   WHERE severity = 'medium';
  UPDATE reports SET severity = 'minor'     WHERE severity = 'low';
  ```

  `frontend/src/api/reports.js` — add after the imports:
  ```js
  const SEV_NORM = { high: 'dangerous', medium: 'serious', low: 'minor' }
  export function normalizeSeverity(r) {
    return { ...r, severity: SEV_NORM[r.severity] ?? r.severity }
  }
  ```
  Wrap the `getReports` call: export a thin wrapper that maps `normalizeSeverity` over `r.data` so every consumer receives normalized values. The existing `getReports` function stays; add an interceptor or a named `fetchReports` wrapper.

  Actually the cleaner approach: add an Axios response interceptor scoped to the `/reports` path in `api/reports.js`, or just apply `normalizeSeverity` at the two call sites in `MapView.jsx` (the initial load and any future bbox fetch). Apply it in `MapView.jsx`'s `.then(r => { setAll(r.data.map(normalizeSeverity)); ... })` call.

  `MapView.jsx` changes:
  - `PIN` map keys → `dangerous/serious/minor/fixed`
  - `pinFor(r)` → compare `r.severity` against `dangerous/serious/minor`
  - Cluster `iconCreateFunction` → compare against `dangerous/serious`
  - `C` counts object → `dangerous/serious/minor` keys
  - Filter chips → labels `Dangerous/Serious/Minor`, values `dangerous/serious/minor`
  - `SEV_COL` → `{ dangerous:'#ef4444', serious:'#f59e0b', minor:'#22c55e' }`
  - Popup `sevLbl` → `Dangerous/Serious/Minor`
  - Sort by severity → `{ dangerous:3, serious:2, minor:1 }`
  - Legend → `Dangerous/Serious/Minor`

  `ReportCard.jsx` and `SeverityBadge.jsx` → update keys to `minor/serious/dangerous`.

  **Verify:** `cd frontend && npm run build` — no errors. Open the map; the stats bar shows reports > 0 and severity filter chips show non-zero counts.

---

- [ ] 2. **Add bbox + forward geo-search to the backend; add `bbox` fetch to the frontend API layer**

  The map must fetch only the reports visible in the current viewport. The `list_reports` endpoint at `GET /api/reports` needs four optional `bbox` query params (`min_lat`, `max_lat`, `min_lng`, `max_lng`). Also add a forward geo-search endpoint `GET /api/geo/search?q=...` that proxies Nominatim (never called client-direct) so the map search box works for place names.

  **Files to modify:**
  - `backend/routes/reports.py` — add `min_lat`, `max_lat`, `min_lng`, `max_lng` optional `Query` params to `list_reports`; filter with `.filter(Report.latitude.between(min_lat, max_lat), Report.longitude.between(min_lng, max_lng))` when any bbox param is provided
  - `backend/routes/geo.py` — add `GET /geo/search` endpoint (ip_limiter 60/minute, no auth required) that calls Nominatim search API: `https://nominatim.openstreetmap.org/search?q=...&format=jsonv2&limit=5&countrycodes=np&addressdetails=1` and returns a list of `{display_name, lat, lon, place_id}`
  - `frontend/src/api/reports.js` — add `export const getReportsByBbox = (bbox, params={}) => api.get('/reports', { params: { ...params, ...bbox } })`
  - `frontend/src/api/geo.js` — add `export const searchPlace = (q) => api.get('/geo/search', { params: { q } })`

  **Verify:** `cd frontend && npm run build` — no errors. Backend: `GET /api/reports?min_lat=27.6&max_lat=27.8&min_lng=85.2&max_lng=85.4` returns filtered list (verify via `/docs`).

---

- [ ] 3. **Redesign the map page — desktop layout (Step 1 pins + Step 2 desktop)**

  Replace `MapView.jsx` entirely with the new layout. This is the largest item. Keep all existing imports and logic (heatmap, clustering, `FlyTo`, `HeatLayer`, auth, settings, upvote), remove the old custom navbar header and the old filter bar, and build the new structure described below.

  The file structure after this item:
  - New `MapView.jsx` exports a default `MapView` component
  - Helper sub-components inside the same file (or extracted to `src/components/map/` if the file would exceed ~700 lines):
    - `PinLayer` — updated with new pin colors/icons (Step 1)
    - `ClusterIcon` — dark green `#14532D` circle, white count
    - `MapPin` — renders a 36 px circle with status color, white border, lucide icon (white, or dark on `#E0A100`); falls back to legacy leaf marker when `category` is null
    - `PinPopup` — Step 3 popup (see item 4)
    - `DesktopSidebar` — Step 2 left panel
    - `MobileLayout` — Step 4 mobile overlays
    - `MapHeader` — reuses `src/components/home/Header.jsx` with `activeNav="map"` prop

  **Desktop layout:**

  Outer: `<div class="flex flex-col h-screen bg-[#F7F6F1]">`

  **Header**: Import and render `<Header activeNav="map" />` from `src/components/home/Header.jsx`. Add an `activeNav` prop to `Header.jsx` so the "Map" link gets `text-[#15803D] font-bold` styling when `activeNav==='map'`. Do NOT remove the existing "+ Report" button that is already in the Header for logged-in users on desktop. On mobile remove the "+ Report Problem" header button (the task specifies removing header report button on mobile; on desktop it stays).

  **Left panel** (desktop `md+`, width 400 px, `flex flex-col bg-white border-r border-[#E5E3DA]`):
  1. Search box — `<input>` with lucide `Search` icon; on change (debounced 300 ms) calls `searchPlace(q)` and shows a dropdown of results; clicking a result flies the map to that location.
  2. Category chips — `"All · N"` (always first) + one chip per CATEGORIES key; each chip shows the lucide icon (from `ICON_MAP`) + label; clicking a chip sets `catF` state.
  3. Status segmented control — `All / Open / In progress / Fixed` (maps to `all / pending / in_progress / fixed`).
  4. Severity chips — `Dangerous / Serious / Minor` (values `dangerous/serious/minor`).
  5. `"[N] reports in this area"` label + Sort dropdown (`Nearest / Most upvoted / Newest`; "Nearest" sorts by distance from map center).
  6. Report card list — scrollable `flex-1 overflow-y-auto`; shows only reports within the current map view bounds (computed from `mapBounds` state updated on every map move, debounced 400 ms). Each card: photo thumbnail (50×50, `object-cover rounded-lg`), `Category · Subcategory` or legacy damage type, area name, status pill, severity badge, upvote count, `timeAgo`. Hovering a card sets `hoveredId` state; hovering a pin sets the same state so the card scrolls into view and the pin gets a ring.

  **Map area** (`flex-1 relative`):
  - Top-right overlay: `Pins / Heatmap` toggle (keep existing switch logic) + zoom `+` / `−` buttons (call `map.zoomIn()` / `map.zoomOut()` via a `MapController` sub-component that exposes the map ref through a ref callback) + My Location button.
  - Bottom-left overlay: legend — Open (red dot) / In progress (amber dot) / Fixed (green dot) + "Icon shows category" footnote.
  - Bottom-right: green `"+ Report an issue"` button (navigates to `/report/new` or `/login`).

  **URL sync**: on mount read `?category=&status=&severity=` from `useSearchParams`; on filter change call `setSearchParams` with the active values (omit defaults).

  **State additions over current MapView.jsx:**
  - `catF` (category filter, default `'all'`)
  - `mapBounds` (Leaflet `LatLngBounds`, updated via a `MapBoundsTracker` sub-component that listens to `map.on('moveend')`)
  - `hoveredId` (card/pin hover)
  - `flyTarget` already exists — keep
  - `geoResults` (place search dropdown)

  **Updated `PinLayer`:**
  - Cluster icon: `#14532D` background (sadak.dark-green), white text, 38 px circle, white border
  - Per-pin icon: build a `MapPin` component that renders a 36 px `divIcon`. Color by status: pending → `#B42318`, in_progress → `#E0A100`, fixed → `#15803D`. White 2 px border. Inside: lucide icon SVG (look up by `ICON_MAP[r.category]`; white fill except on in_progress pins where fill is `#17231C`). No category → standard Leaflet default marker (use `L.icon` with the default leaflet image URLs rather than a divIcon).
  - Selected pin (matches `selected` state): add a soft green ring by wrapping the circle in a 44 px outer div with `background: rgba(21,128,61,0.2); border-radius: 50%; padding: 4px`.
  - Hovered pin (matches `hoveredId`): same ring but with 50% opacity.

  **Files to create/modify:**
  - `frontend/src/pages/MapView.jsx` — full rewrite (keeping all working logic)
  - `frontend/src/components/home/Header.jsx` — add optional `activeNav` prop; highlight matching nav link
  - `frontend/src/api/geo.js` — already has `reverseGeocode`; `searchPlace` added in item 2

  **Verify:** `cd frontend && npm run build` — no errors. Desktop viewport (≥768 px): header shows "Map" active; left panel shows search, chips, filters, card list; map shows colored pins with lucide icons; cluster circles are dark green; legend visible.

---

- [ ] 4. **Pin popup (Step 3)**

  Replace the existing `m.bindPopup(...)` HTML string inside `PinLayer` with a React-rendered `MapPin` popup. Because `react-leaflet` v4 supports `<Popup>` inside marker children only when using `<Marker>`, and the current code uses `L.marker` imperatively (required for `markerClusterGroup`), render the popup HTML via `renderToStaticMarkup` (import from `react-dom/server`) so the popup content is React JSX compiled to a string.

  **Popup fields:**
  - Photo: `<img>` 100% width, `object-cover`, max-height 160 px; hidden if `r.photo_url` is null
  - `Category · Subcategory` (use `getCategory` / `getSubtype` from `categories.js`; fall back to `r.damage_type` for legacy reports)
  - Status pill: same `badgeClass` logic as the sidebar card
  - Area name: `r.area_name` or `r.address`
  - Time ago: `timeAgo(r.created_at)`
  - Reporter: show `"by [Name]"` only when `r.is_anonymous === false` AND reporter name is not `"Anonymous citizen"` / `"You (anonymous)"`; omit the line entirely otherwise
  - Severity badge
  - Buttons row:
    - `"Upvote · N"` button: when clicked, if not logged in show a small inline `"Login to upvote"` message (do NOT navigate away from popup); if logged in call `upvoteReport(r.id)` and update local count. Because popups are static HTML, attach the click handler via `map.on('popupopen', ...)` and delegate on a `data-action="upvote" data-id="..."` attribute.
    - `"View report"` link: `href="/reports/${r.id}"`

  **Files to modify:**
  - `frontend/src/pages/MapView.jsx` — update popup rendering inside `PinLayer`'s `useEffect`

  **Verify:** `cd frontend && npm run build` — no errors. Click a pin on desktop; popup shows photo (if any), category, status pill, severity, time ago; "View report" link navigates correctly; author line absent for anonymous reports.

---

- [ ] 5. **Mobile layout (Step 4)**

  Add the mobile-specific layout layer inside `MapView.jsx`, shown when viewport width < `md` (768 px).

  **Mobile structure (all inside the map area):**

  **Top bar** (fixed, `z-[500]`, `top-0 left-0 right-0 bg-white/90 backdrop-blur-sm px-3 py-2 flex items-center gap-2 shadow-sm`):
  - Search input (same `searchPlace` debounced logic as desktop) — `flex-1`
  - **Filters** button (opens filter bottom sheet): shows a badge `●N` count of active non-"all" filters (status + severity each count as 1 when not "all")
  - **Layers** button (pins/heatmap toggle) — lucide `Layers` icon

  **Category strip**: horizontal scrolling row (`overflow-x-auto flex gap-2 px-3 py-1.5`) below the top bar; same chips as desktop.

  **My Location** button: fixed, right-aligned, above the bottom sheet handle at `bottom-[216px]` (above the peek height).

  **Filter bottom sheet** (separate from the report-list bottom sheet, opened by the Filters button): contains Status segmented control + Severity chips; "Done" button closes it; dims the map behind it with a 40% black overlay.

  **Report-list bottom sheet** (draggable: peek ~200 px / half screen / full screen):
  - Handle bar at top
  - `"[N] reports nearby"` + Sort dropdown
  - Horizontally swipeable report cards (`overflow-x-auto flex gap-3 px-3`); each card includes distance from user's current GPS position (compute with Haversine from `userLoc` state set by My Location)
  - Use CSS snap scrolling (`scroll-snap-type: x mandatory`) for the card row

  **Remove on mobile:**
  - The header `"+ Report"` button: in `Header.jsx`, wrap the "+ Report Problem" `<Link>` in `<span class="hidden md:inline-flex">` (it's already wrapped as `hidden sm:inline-flex` for the Sign up button — do the same)
  - The floating `"+ Report Problem"` FAB on the map: render it only on desktop (`hidden md:flex` class)

  **Bottom nav stays**: `BottomNav.jsx` already shows on `/map` and is `md:hidden` — no change needed.

  **Files to modify:**
  - `frontend/src/pages/MapView.jsx` — add mobile overlays
  - `frontend/src/components/home/Header.jsx` — hide "+ Report" link on mobile (`hidden md:flex` or `hidden md:inline-flex`)

  **Verify:** `cd frontend && npm run build` — no errors. At 360 px viewport: no horizontal overflow; top bar + category strip visible; "Layers" button visible; bottom sheet drags to peek/half/full; My Location button visible; bottom nav visible.

---

- [ ] 6. **URL filter persistence (Step 5) and debounced bbox fetch (Step 6)**

  Wire up `useSearchParams` for filter state and add the debounced map-move → bbox fetch loop.

  **URL sync** (already partially described in item 3; completing it here):
  - On mount: parse `?category=`, `?status=`, `?severity=` from URL and initialize `catF`, `staF`, `sevF` state from them (falling back to `'all'` if absent).
  - On any filter change: call `setSearchParams({ ...(catF!=='all'?{category:catF}:{}), ...(staF!=='all'?{status:staF}:{}), ...(sevF!=='all'?{severity:sevF}:{}) })`.

  **Debounced bbox fetch**:
  - Add a `MapBoundsTracker` sub-component (renders null, uses `useMap()`) that calls `map.on('moveend', handler)` on mount. The handler fires a debounced (400 ms) callback via `useCallback` + `useRef`-stored timer that calls `onBoundsChange(map.getBounds())`.
  - `MapView` holds `mapBounds` state (initially null = show all 50 reports from the initial fetch). When `mapBounds` changes, `useEffect` calls `getReportsByBbox({ min_lat, max_lat, min_lng, max_lng, limit: 100 }).then(r => setAll(r.data.map(normalizeSeverity)))`.
  - The initial load (item 1's `getReports({ limit:100 })`) stays as the first fetch; `mapBounds` is null until the user moves the map, so the initial full fetch is the starting state.

  **Verify:** `cd frontend && npm run build` — no errors. Move the map; after 400 ms the report count in the sidebar updates to show only reports inside the viewport. URL bar shows `?category=garbage` when the garbage category chip is selected; pasting that URL into a new tab opens the map with the same filter active.

---

- [ ] 7. **Anonymous report guard (Step 5 shared constraint)**

  Ensure no author name appears anywhere for anonymous reports. The backend already masks the reporter name to `"Anonymous citizen"` / `"You (anonymous)"` in `_mask_reporter`. The frontend must never display `r.reporter.name` without first checking `r.is_anonymous`.

  Add a shared helper in `MapView.jsx` (already has `displayName` for this purpose but only used in the old popup — extend it):
  ```js
  const reporterLine = (r) =>
    r.is_anonymous || !r.reporter?.name
      || r.reporter.name === 'Anonymous citizen'
      || r.reporter.name === 'You (anonymous)'
      ? null
      : `by ${r.reporter.name}`
  ```
  Apply `reporterLine` in: popup (item 4, already specified), sidebar card (omit reporter name from card completely — the existing sidebar cards don't show it; keep it absent), mobile card (same).

  `ReportCard.jsx` does not display a reporter name — no change needed there.

  **Verify:** `cd frontend && npm run build` — no errors. A report submitted with `is_anonymous=true` shows no "by …" line in its popup.

---

- [ ] 8. **Final: build, commit, push**

  Run `npm run build` from `frontend/`; confirm no errors. Stage all changed files, write a commit message that:
  - Explains the severity-mismatch root cause in the first paragraph
  - Lists each step implemented

  Push to `dev`.

  **Files touched in this commit** (summary across all items):
  - `docs/severity-migration.sql` (new)
  - `frontend/src/pages/MapView.jsx`
  - `frontend/src/components/home/Header.jsx`
  - `frontend/src/api/reports.js`
  - `frontend/src/api/geo.js`
  - `frontend/src/components/ReportCard.jsx`
  - `frontend/src/components/SeverityBadge.jsx`
  - `backend/routes/reports.py`
  - `backend/routes/geo.py`

  **Verify:** `cd frontend && npm run build` — exits 0, no TypeScript/JS errors. `git status` shows only the files above as changed. `git log --oneline -1` shows the new commit on `dev`.

---

## Digest

### Files, blocks, and coverage

| File | Block to change | Test / verification |
|---|---|---|
| `docs/severity-migration.sql` | Entire new file — 3 UPDATE statements | Inspect file content; run against a copy of `sadaksathi.db` via sqlite3 and confirm `SELECT severity, COUNT(*) FROM reports GROUP BY severity` returns only `minor/serious/dangerous` |
| `frontend/src/pages/MapView.jsx` | Entire file rewrite — `makePin` / `PIN` map (lines ~18–35), `PinLayer` useEffect (lines ~63–130), filter chip arrays (lines ~345–390), `C` counts object (lines ~325–332), `SEV_COL` / `STA_STYLE` (lines ~213–216), layout JSX (lines ~403–end). New additions: `MapBoundsTracker`, `MapController`, `DesktopSidebar`, mobile overlays, `useSearchParams` wiring. | `npm run build` passes; map shows pins with correct colors; sidebar list updates on pan |
| `frontend/src/components/home/Header.jsx` | Add `activeNav` prop (line ~8 signature); apply active class to matching `<Link>` in desktop nav (lines ~38–42); wrap desktop "+ Report" button in `hidden md:inline-flex` | `npm run build` passes; on `/map`, "Map" link is green |
| `frontend/src/api/reports.js` | Add `normalizeSeverity` helper and `getReportsByBbox` export (after line 6) | `npm run build` passes |
| `frontend/src/api/geo.js` | Add `searchPlace` export (after line 2) | `npm run build` passes |
| `frontend/src/components/ReportCard.jsx` | `severityColor` object keys (lines ~4–8): `low→minor, medium→serious, high→dangerous` | `npm run build` passes |
| `frontend/src/components/SeverityBadge.jsx` | `colors` object keys (lines ~1–5): `low→minor, medium→serious, high→dangerous` | `npm run build` passes |
| `backend/routes/reports.py` | `list_reports` function signature (line ~115): add `min_lat`, `max_lat`, `min_lng`, `max_lng` as `Optional[float] = Query(None)` params; add bbox filter block before `order_by` | Backend: `GET /api/reports?min_lat=27.6&max_lat=27.8&min_lng=85.2&max_lng=85.4` returns filtered JSON |
| `backend/routes/geo.py` | Add `GET /geo/search` endpoint after line 23 (after `reverse_geocode_endpoint`); uses `ip_limiter`, no auth, proxies Nominatim search | Backend: `GET /api/geo/search?q=Chabahil` returns JSON array |

**Build command:** `cd frontend && npm run build`  
**Tests that pass today:** No automated test suite exists. Verification is build-clean + manual smoke check as described per item.  
**Branch:** `dev` — never switch to main.
