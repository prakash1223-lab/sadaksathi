# Report wizard step 1: photo intake and AI category suggestion

This change adds the first step of the new four-step report flow at `/report/v2`: a shared category taxonomy on both backend (`backend/core/categories.py`) and frontend (`src/constants/categories.js`), a new authenticated `POST /api/reports/analyze` endpoint that classifies one photo against that taxonomy via Gemini, and the Step 1 screen (photo capture with compression, previews, AI suggestion card, discard confirmation) plus a Step 2 placeholder, with the wizard state held in `ReportWizardContext`. The old `/report/new` form, its `/ai/analyze` backend, and the database are untouched, and no Supabase upload happens during analysis. The analysis path is solid end to end, but the wizard context is remounted on navigation between the two routes, so the photos and AI result the context exists to carry into steps 2-4 are destroyed the moment the user taps Next.

**Watch for:** the per-route `ReportWizardProvider` in `App.jsx` means state does not survive navigation to `/report/v2/details` (confirmed). The AI error state is captured but never shown to the user (confirmed). Analysis is only re-run when the first photo changes, so swapping the lead photo consumes Gemini quota and there is no user feedback if it fails.

**Verdict**: CHANGES_REQUESTED

## High-level view

The taxonomy is a dual source of truth: five categories with the requested subtypes, matching keys on both sides, Nepali labels and lucide icon names on the frontend, and a `LEGACY_TYPE_MAP` that folds the old single-field damage types into `roads.*`. Nothing but the new prompt consumes it yet, which is the expected scope for step 1.

The analyze endpoint follows the existing report-endpoint pattern: login required, per-user 20/hour limit keyed off the JWT subject, 5 MB input cap, `process_photo` (EXIF strip + resize) before classification, no Supabase upload. Gemini responses are validated against the taxonomy with unknown keys nulled, and every Gemini failure path returns the all-null result rather than a 500.

The Step 1 screen matches the spec closely: capture/gallery hidden inputs, up to 3 compressed photos, first-photo-only analysis, skeleton then suggestion card with translated labels, null-category fallback, footer button gated on one photo plus analysis completion. The gating logic that decides which state the card shows conflates "AI said not a civic issue" with "AI request failed", because `aiError` is stored but never rendered.

The routing wraps each wizard route in its own `ReportWizardProvider` instance. That is the defect that matters: the context's entire purpose is carrying photos and the AI result into later steps, and each route gets a fresh, empty provider, so navigation to step 2 discards everything.

<details>
<summary>Issues (3)</summary>

1. **Wizard state lost between steps (confirmed)** — Each `/report/v2` route mounts its own `ReportWizardProvider`, so navigating to `/report/v2/details` unmounts the provider and resets photos/aiResult. Wrap both routes in a single layout-level provider (nested routes with an `<Outlet/>`, or hoist the provider above the `Routes`).
2. **AI error never shown (confirmed)** — `setAiError` stores the failure but no component renders `aiError`; on request failure the card shows the "couldn't recognise an issue" null-category text, which misleads the user into thinking the photo was rejected. Add an error state to `AiCard` or surface `aiError` via the existing toast.
3. **Step 2 close discards without confirmation (confirmed)** — `Step2Placeholder.onClose` calls `resetWizard()` and navigates away without the "Discard this report?" dialog that step 1 has, so the wizard can be silently discarded from step 2. Reuse the discard dialog.

</details>

<details>
<summary>Details</summary>

### Shared taxonomy and legacy mapping

`CATEGORIES` covers the five requested categories with the exact snake_case keys and subtypes on both the Python and JS sides; the frontend adds `labelEn`/`labelNp`, the requested lucide icons (Construction, Lightbulb, ShieldAlert, Trash2, Leaf), and Nepali labels for every subtype. `LEGACY_TYPE_MAP` maps the old damage types (pothole, crack, broken_surface, waterlogging, other) to `roads.*` pairs; the old form's reports keep their `damage_type` field untouched. The Python and JS copies are kept in sync by convention only — there is no build-time check that the two dicts agree. For a hand-maintained pair of ~40 keys this is tolerable drift risk at this stage, but step 2 should derive one from the other or add a test that compares key sets.

### Analyze endpoint: auth, quota, and input handling

`POST /api/reports/analyze` requires `get_current_user` and is limited to 20 per hour via `user_limiter`, whose key function extracts the JWT subject without a DB hit and falls back to client IP for unauthenticated calls (which auth then rejects anyway). The photo is capped at 5 MB, read fully into memory, and passed through `process_photo` in a threadpool before classification — so the bytes Gemini sees are already EXIF-stripped and resized, and nothing is written to Supabase or disk. Unreadable images surface as a 400 from `process_photo`, re-raised rather than swallowed into a 500. The frontend already compresses, so the server-side `process_photo` is a second resize — defense in depth, since the client is not trusted.

The classifier builds its prompt directly from the shared `CATEGORIES` dict, so the taxonomy the model can choose from can never diverge from the one the frontend validates against. Responses are fenced-markdown-stripped, JSON-parsed, and every field is checked: a category not in the taxonomy nulls the subcategory too, a subcategory not belonging to the returned category nulls it, confidence is clamped to 0-1, and a non-string or empty description becomes null. Missing/invalid Gemini key, network failure, bad JSON, and unexpected exceptions all return the all-null result with confidence 0, so the "never 500" contract holds for the Gemini leg. The endpoint is additive: the public `/ai/analyze` endpoint the old form calls is unchanged, so `/report/new` behavior is unaffected.

One quota consideration: the Step 1 client re-requests analysis whenever the first photo identity changes — picking a replacement via camera (which resets the wizard) or deleting the lead photo both trigger a new call against the 20/hour budget. With a 3-photo cap this is at most a handful of calls per report attempt, but a user retrying bad photos repeatedly can exhaust the limit and get a 429 that the UI will render as "couldn't recognise an issue" (see the error-surfacing issue).

### Wizard state does not survive step navigation

`App.jsx` wraps each of `/report/v2` and `/report/v2/details` in its own `ReportWizardProvider`. These are separate route elements, so moving from step 1 to step 2 unmounts the step 1 subtree, provider included, and the step 2 route mounts a provider with fresh state: `photos` is `[]` and `aiResult` is null. `Step2Placeholder` reads `photos.length` from that empty context, and every subsequent step will too — the context fulfills its contract only within a single step. The fix is structural, not a workaround: nest both paths under one provider, e.g. a layout route at `/report/v2` whose element is the provider wrapping a `<Routes>`/`<Outlet/>`, or hoist the provider above all routes (it renders nothing when unused). Until this is fixed, the "Use suggestion" button on step 1 is a dead end — step 2 will behave as if the report were empty.

### Step 1 screen behavior

The upload flow matches the spec: `capture="environment"` on the camera input, `multiple` on gallery, `compressPhoto` (1600px, JPEG q82, EXIF-orientation-aware) applied to every selected file, hard cap of 3 via both the picker slice and `addPhotos`, and previews from created/revoked object URLs. The analysis effect keys on `photos[0]`, so adding photos 2 and 3 does not burn another Gemini call — only a change to the lead photo does. `canProceed` requires at least one photo, and both `aiLoading` and a local `compressing` flag to be false; the footer button is 48px tall and the primary label switches between "Use suggestion →" and "Next →" based on whether a category came back. The shared `WizardHeader` renders the X, centered title, N/4, and 4-segment progress bar.

The gap is error surfacing: the analyze effect's catch branch calls `setAiError(detail)` and clears the result, but `AiCard` only knows loading, result, and null-category states. A network failure or 429 therefore renders the "We couldn't recognise an issue. You'll pick the category next." fallback, which tells the user the photo was judged and found non-civic when the request never completed. Distinguishing those two states matters for trust: a retry is the right action on failure, doing nothing is fine on a genuine null.

`Step2Placeholder` discards the wizard on close without the confirmation dialog, and given the provider bug the photos are already gone by the time it renders anyway. Once state persistence is fixed, its close handler should match step 1's confirm-then-discard behavior, since from step 2 the user has even more invested.

### Translation and styling

The wizard carries its own `STRINGS` map (English + Nepali) with a `useLang` hook reading the same `sadak_lang` localStorage key and account setting the home header uses, and the language code ('ne') matches what `Header`'s toggle writes. All strings from the spec are present, including the EXIF chip, "Up to 3 photos", the suggestion header with the "(you can change it)" caveat, and the null-category fallback. Every wizard string lives in this new map rather than in any shared translation module — the codebase's other pages inline their own strings too, so this is consistent with existing practice, but a fourth string-table convention is accumulating. The page uses the `sadak.*` palette, Plus Jakarta Sans, 44px+ controls, and a 640px desktop column; the bottom nav and Navbar are both suppressed on `/report/v2*` via the standalone-path check and the explicit prefix guard, and the old `/report/new` route renders exactly as before.

### Test coverage

Nothing is tested. The commit records a clean `npm run build` and `py_compile`/import smoke checks of the three new backend modules, which is what was asked for this pass, but the behaviors with real failure modes — context persistence across step navigation, the analyze endpoint's null-fallback on Gemini failure, rate-limit enforcement, the disabled-state gating on the footer button — have no automated coverage. The provider bug is precisely the kind of thing a single render-and-navigate test would have caught.

</details>

<details>
<summary>Files</summary>

- `backend/core/categories.py` — new shared `CATEGORIES` taxonomy + `LEGACY_TYPE_MAP`
- `backend/ai/classifier.py` — `analyze_civic_photo_bytes` with taxonomy-validated, never-throwing Gemini classification
- `backend/routes/reports.py` — new `POST /reports/analyze` (auth, 20/hour, process_photo, no upload)
- `frontend/src/constants/categories.js` — frontend mirror with Nepali labels, icons, legacy map
- `frontend/src/contexts/ReportWizardContext.jsx` — wizard state (photos, aiResult/loading/error, reset)
- `frontend/src/pages/report-v2/Step1Photo.jsx` — step 1 screen (upload, previews, AI card, footer, discard dialog)
- `frontend/src/pages/report-v2/Step2Placeholder.jsx` — "Step 2 coming next" placeholder
- `frontend/src/pages/report-v2/WizardHeader.jsx` — shared header with 4-segment progress bar
- `frontend/src/pages/report-v2/i18n.js` — en/ne wizard strings + `useLang`
- `frontend/src/pages/report-v2/index.js` — barrel export
- `frontend/src/App.jsx` — `/report/v2` routes (each with its own provider — the bug), standalone-path handling
- `frontend/src/components/home/BottomNav.jsx` — hides on `/report/v2*`
- `frontend/src/api/reports.js` — `analyzeReportPhoto` client call

Full diff: `git diff b9b080043745b305ee14c257166e08d375db9610..HEAD`

</details>
