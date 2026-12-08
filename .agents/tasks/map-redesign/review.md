# Map Redesign — Code Review

## Commits reviewed

| SHA | Subject |
|-----|---------|
| `372ba40` | fix: resolve B1/B2/B3 review blockers in MapView |
| `7ffe505` | fix: resolve B1 and B2 review blockers from map-redesign |
| `fd3f05d` | feat: redesign map page; fix severity mismatch bug (0 reports) |

Build evidence: `npm run build` — exit 0, 3134 modules (frontend only; no backend test suite run).

---

## Evidence summary

### Step 0 — Bug fix
- `docs/severity-migration.sql` exists and contains three idempotent `UPDATE` statements (`high→dangerous`, `medium→serious`, `low→minor`). The `WHERE` clauses match only legacy values, making re-runs safe. ✓
- `frontend/src/api/reports.js` exports `normalizeSeverity()` and applies it to every API response in `MapView.jsx`. ✓
- `frontend/src/api/geo.js` `searchPlace()` calls `/geo/search` via the backend proxy; it never calls Nominatim directly. ✓
- `backend/routes/geo.py` implements `GET /geo/search` as an `httpx` proxy to Nominatim. ✓
- Commit message describes root cause clearly (SeverityEnum `high/medium/low` stored by old wizard; v2 wizard stores plain strings `dangerous/serious/minor`). ✓
- **BLOCKER — B1:** `ReportOut.severity` is typed `SeverityEnum` (`backend/routes/reports.py` line 66), which only contains members `low`, `medium`, `high`. v2 reports in the database store the plain strings `dangerous`, `serious`, or `minor`. When `list_reports` or `get_report` constructs `ReportOut(severity=report.severity)` for a v2 report (lines 206, 336), Pydantic v2 raises `ValidationError` because those strings are not valid `SeverityEnum` members. FastAPI returns HTTP 500 for every request that touches a v2 report. The normalization in `normalizeSeverity()` on the frontend is irrelevant here — the response never reaches the client. The fix requires either expanding `SeverityEnum` to include the v2 values or changing `ReportOut.severity` to `Optional[str]`.

### Step 1 — Pins & clusters
- Status colors: `pending → #B42318`, `in_progress → #E0A100`, `fixed → #15803D` (`MapView.jsx` lines 27–29). ✓
- White border (`border: 2px solid white`) on all pin variants. ✓
- Category icon inside pin (`categoryIconSvg()` lines 50–64); white on colored, dark (`#17231C`) on yellow/amber (`in_progress`). ✓
- Legacy reports without category use plain circle pin (`makeMapPin` lines 70–84). ✓
- Clusters: dark green (`#14532D`) circle, white count, white border (`PinLayer` lines 141–147). ✓
- Selected/hovered pin: outer ring with `rgba(21,128,61,...)` background (`makeMapPin` lines 100–105). ✓

### Step 2 — Desktop layout
- Left panel 400 px (`style={{ width: 400 }}`). ✓
- Search calls `searchPlace()` → `/api/geo/search` (backend proxy). ✓
- Category chips use `CATEGORIES` from `categories.js` with `ICON_MAP` for icons. ✓
- Status segmented control: All / Open / In progress / Fixed. ✓
- Severity chips: All / Dangerous / Serious / Minor. ✓
- Report list shows `visibleFiltered` (bounds-filtered); `handleBoundsChange` calls `setBounds` and re-fetches via bbox. Debounce 400 ms in `MapBoundsTracker`. ✓
- Card hover sets `hoveredId`; card click sets `selected`. Pin receives both props. ✓
- Map controls top-right: Pins/Heatmap toggle, zoom +/−, My location. ✓
- Legend bottom-left with three status colors. ✓
- "Report an issue" green button bottom-right (`hidden md:flex`). ✓
- Filter state in URL via `useSearchParams` (`setSearchParams` in `useEffect` lines ~328–335). ✓

### Step 3 — Pin popup
- Fields: photo, `Category · Subcategory`, status pill, area, time ago, severity. ✓
- Anonymous guard (`reporterLine` lines 178–181): `is_anonymous` flag plus name-string fallback. No "Anonymous citizen" label rendered for anonymous reports. ✓
- Upvote button uses `onUpvote` → `upvoteReport()` (existing API). Not-logged-in path shows "Please log in to upvote." in `#upvote-msg-${id}`. ✓
- "View report" links to `/reports/${r.id}`. ✓

### Step 4 — Mobile layout
- Map full-screen, mobile top bar `fixed top-0 z-[500]` (overlay style). ✓
- Filters button opens bottom sheet with Status + Severity; badge shows `activeFilterCount`. ✓
- Horizontal category chips row below search bar. ✓
- Layers button toggles pins/heatmap. ✓
- My location button positioned `bottom: sheetHeight + 16px`, above bottom sheet. ✓
- Draggable bottom sheet (peek 200 px / half / full) with swipeable report cards and distance. ✓
- No "Report Problem" floating button or header "+ Report" in `MapView.jsx` mobile layout. ✓
- `BottomNav` is rendered by `App.jsx` on `/map` and is not removed. ✓

### Shared
- English + Nepali labels present throughout. ✓
- Lucide icons only (no emoji) after B1–B3 fixes in `372ba40`. ✓
- Anonymous guard applied in popup HTML string and in JSX `reporterLine()` helper. ✓
- `bbox` params sent via `getReportsByBbox`. ✓
- Clustering preserved (`L.markerClusterGroup`). ✓

---

## Blockers

### B1 — `ReportOut.severity: SeverityEnum` rejects v2 severity strings at runtime

**File:** `backend/routes/reports.py`, line 66 (`severity: SeverityEnum`), called from lines 206 and 336.

**Evidence:** `SeverityEnum` (`backend/models/report.py` lines 7–10) defines only `low`, `medium`, `high`. v2 reports store `dangerous`, `serious`, or `minor` in the `String(20)` severity column (`models/report.py` line 29). When Pydantic v2 (≥2.7, specified in `requirements.txt`) validates `ReportOut(severity='dangerous', ...)`, it raises `ValidationError` because `'dangerous'` is not a valid enum member. FastAPI returns HTTP 500. Every `GET /reports` or `GET /reports/{id}` request that touches at least one v2 report fails. The JS-layer `normalizeSeverity()` never executes because the API response never arrives.

**Consequence:** The map shows zero reports even after the SQL migration and JS normalization when any v2 report exists in the database. The root-cause bug is not fully fixed.

**Fix:** Change `ReportOut.severity` from `SeverityEnum` to `str` (or `Optional[str]`), or add `dangerous`, `serious`, `minor` to `SeverityEnum`. The heatmap endpoint already handles both vocabularies correctly as a reference.
