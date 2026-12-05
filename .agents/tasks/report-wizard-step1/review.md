# Report wizard step 1: photo intake and AI category suggestion (re-review)

Second-pass review of the full step-1 change (`b9b0800..HEAD`, two commits: the feature and a fix commit). The prior pass flagged three issues — wizard state lost between steps, AI errors rendered as a false "couldn't recognise" result, and step 2 closing without a discard confirmation. All three are fixed and verified in the current code: `App.jsx` now nests both wizard routes under a single `ReportWizardProvider` with an `<Outlet/>` layout, `AiCard` renders a distinct error state with a working "Try again" that re-analyzes the first photo, and `Step2Placeholder` shows the same `DiscardDialog` as step 1. The old `/report/new` form, its `/ai/analyze` endpoint, and the database remain untouched, and no Supabase upload happens during analysis.

**Watch for:** nothing blocking. Two cosmetic items: the AI card can flash stale content for one paint when the lead photo is swapped (possible), and the footer's `pb-safe` class is not defined in the Tailwind config, so it's a no-op (confirmed).

**Verdict**: APPROVED

## High-level view

The shared taxonomy (Python + JS, identical keys, Nepali labels, lucide icons, legacy map onto `roads.*`) is complete on both sides and is consumed by the Gemini prompt, so the model can only ever return keys the frontend knows how to label. Step 2 should add a key-set parity check between the two dicts, since they are kept in sync by convention only.

The analyze endpoint holds the "never 500" contract end to end: auth, per-user 20/hour rate limit keyed off the JWT subject, 5 MB cap, `process_photo` (EXIF strip + resize) before classification, no upload, and every Gemini failure path (bad key, network, malformed JSON, out-of-taxonomy keys) converges on the all-null result. The one quota note stands: each swap of the lead photo costs a Gemini call, and a 429 now correctly lands in the error card with a retry button rather than masquerading as a null-category verdict.

The Step 1 screen meets the spec: camera input with `capture="environment"`, gallery, 3-photo cap with compression on every photo, first-photo-only analysis, skeleton, suggestion card with translated labels, null-category fallback, and a footer button gated on one photo plus analysis and compression finishing. The wizard context now genuinely survives navigation to `/report/v2/details`, so the "Use suggestion →" button delivers photos and the AI result to step 2 as intended.

<details>
<summary>Issues (3)</summary>

1. **Stale AI card flash on lead-photo swap (possible)** — `aiResult` isn't cleared when the first photo changes, so the effect's first paint after the swap can show the previous photo's suggestion (or null fallback) before the skeleton appears. Clear the result at the start of the effect if the flash is observable in practice.
2. **`pb-safe` is an undefined Tailwind class (confirmed)** — the fixed footer relies on it for safe-area bottom padding; it isn't in `tailwind.config.js`, so the class does nothing and the button may sit close to the gesture bar on notched devices. Add the utility or a `env(safe-area-inset-bottom)` style.
3. **Retry under rate limit (confirmed)** — the error card's "Try again" immediately re-posts when a 429 is the failure, which will keep 429-ing until the hour window advances. Disable the button briefly or add a small backoff when the failure is a 429.

</details>

<details>
<summary>Details</summary>

### Prior-issue fixes, verified

### Prior-issue fixes, verified

The provider fix is structural: a parent route at `/report/v2` whose element is `ReportWizardProvider` wrapping `<Outlet/>`, with `index` and `details` as children behind `ProtectedRoute`, so the provider never unmounts during step navigation. The error-state fix orders `aiError` ahead of the result branch and clears it on retry, so a network failure or 429 no longer renders "We couldn't recognise an issue" — the two meanings (judged-and-rejected vs request-failed) are now distinct, which matters because the right action differs (proceed vs retry). The `analysisFailed` and `tryAgain` strings exist in both languages. Step 2's close handler now gates on `photos.length` and shows the shared `DiscardDialog` before discarding.

### Shared taxonomy and legacy mapping

### Shared taxonomy and legacy mapping

Both sides carry the exact snake_case keys, subtypes, Nepali labels, lucide icons, and `LEGACY_TYPE_MAP` folding the old damage types into `roads.*`. The frontend mirror is a manual copy; a drift here means the model returns a key the UI can't label, though the backend validation would null an unknown category anyway, so the failure mode is a lost suggestion rather than a crash. A build-time key-parity check between the two dicts is the right next-step investment.

### Analyze endpoint: auth, quota, and input handling

### Analyze endpoint: auth, quota, and input handling

`POST /api/reports/analyze` requires `get_current_user`, carries `@user_limiter.limit("20/hour")` keyed off the JWT subject, caps input at 5 MB, and runs the bytes through `process_photo` in a threadpool (unreadable bytes surface as a 400) before classification; nothing is written to Supabase or disk. The prompt is generated from `CATEGORIES` itself, and responses are fully validated (unknown category nulls the pair, mismatched subcategory nulled, confidence clamped, empty description nulled), with every Gemini failure mode converging on the all-null result — the never-500 contract holds. The public `/ai/analyze` the old form calls is unchanged, so `/report/new` is unaffected.

Quota behavior: the client re-requests whenever the first photo's identity changes (camera replacement, or deleting the lead photo so the second promotes). With the 3-photo cap that's a handful of calls per attempt, but a user cycling bad lead photos can hit the 20/hour ceiling; the 429 now arrives in the error card with a retry button, which is the right recovery path — though an immediate retry under a rate limit will also 429 until the window passes. A small backoff or a disabled-while-limited state on the retry button would smooth that.

### Step 1 screen behavior

### Step 1 screen behavior

The analysis effect keys on `photos[0]`, so photos 2 and 3 never burn a Gemini call. `canProceed` requires one photo with `aiLoading` and `compressing` both false; after an analysis error the attempt has finished, so the user can proceed with "Next →" while the error card still offers a retry — a reasonable reading of the spec's "analysis finished".

The one-frame flash: the analysis effect only sets `aiLoading(true)` once it runs, after the post-change paint, so a stale `aiResult` can appear briefly when the lead photo swaps. Cosmetic, and only visible if the swap and paint race lands unfavorably.

### Translation and styling

### Translation and styling

All spec strings exist in English and Nepali, including the new error/retry strings, and `useLang` reads the same `sadak_lang` key the home header uses. The `pb-safe` class on the fixed footer is not defined in the Tailwind config, so the intended safe-area inset never applies.

### Test coverage

Still no automated tests. The build is clean and the backend modules compile, but context persistence across navigation, the analyze null-fallback, rate-limit enforcement, and the footer gating remain untested. Now that the provider layout is correct, a single render-and-navigate test asserting `photos.length` survives the step-1 → step-2 transition would lock in the fix that was just made.

</details>

<details>
<summary>Files</summary>

- `backend/core/categories.py` — shared `CATEGORIES` taxonomy + `LEGACY_TYPE_MAP`
- `backend/ai/classifier.py` — `analyze_civic_photo_bytes`, taxonomy-validated, never-throwing
- `backend/routes/reports.py` — new `POST /reports/analyze` (auth, 20/hour, process_photo, no upload)
- `frontend/src/constants/categories.js` — frontend mirror with Nepali labels, icons, legacy map
- `frontend/src/contexts/ReportWizardContext.jsx` — wizard state (photos, aiResult/loading/error, reset)
- `frontend/src/pages/report-v2/Step1Photo.jsx` — step 1 screen with error-aware AI card
- `frontend/src/pages/report-v2/Step2Placeholder.jsx` — placeholder with discard confirmation
- `frontend/src/pages/report-v2/WizardHeader.jsx` — shared header, 4-segment progress bar
- `frontend/src/pages/report-v2/DiscardDialog.jsx` — shared discard confirmation (new in fix commit)
- `frontend/src/pages/report-v2/i18n.js` — en/ne strings incl. analysisFailed/tryAgain
- `frontend/src/App.jsx` — single provider + Outlet layout for both wizard routes
- `frontend/src/components/home/BottomNav.jsx` — hidden on `/report/v2*`
- `frontend/src/api/reports.js` — `analyzeReportPhoto` client call

Full diff: `git diff b9b080043745b305ee14c257166e08d375db9610..HEAD`

</details>
