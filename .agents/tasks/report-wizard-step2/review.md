# Review: Report Wizard Step 2 — Category + Details

Commit: `3b737e4fc9d2475e318611285dead29dfd245c58`
Branch: dev

## Evidence summary

Build evidence is in the commit message: `npx vite build EXIT:0, zero errors, 3127 modules transformed`. No re-run needed.

---

## PART A: Database

**migration.sql** — 4 `ALTER TABLE … ADD COLUMN IF NOT EXISTS` statements: `category VARCHAR(50)`, `subcategory VARCHAR(50)`, `severity VARCHAR(20)`, `affected VARCHAR(255)`. ✓

**backend/models/report.py** — 3 new nullable columns added (`category`, `subcategory`, `affected`). The `severity` column pre-existed as `String(20), nullable=False, default="medium"` and was not touched. The migration's `ADD COLUMN IF NOT EXISTS severity` is harmless (idempotent) and covers the case of databases that may not yet have that column. No existing columns were altered. ✓

**backend/scripts/backfill_categories.py** — exists, queries `damage_type IS NOT NULL AND category IS NULL`, resolves each via `LEGACY_TYPE_MAP` imported from `core.categories`, commits updated rows. ✓

---

## PART B: POST /api/reports/describe endpoint

- Declared at `reports.py:67`, before the parameterised `POST /{report_id}/upvote` path at line 309 and before `POST ""` at line 208. No FastAPI routing conflict. ✓
- `@user_limiter.limit("10/hour")` applied; the `user_limiter` uses user-keyed rate limiting consistent with other authenticated endpoints. ✓
- `current_user: User = Depends(get_current_user)` enforces login. ✓
- Pydantic `DescribeRequest` schema: `category: str`, `subcategory: str`, `severity: str`, `user_text: Optional[str]`, `language: str = 'en'`. ✓
- Calls Gemini, respects `body.language` (`np` → Nepali, else English). ✓
- Returns `{"description": text}` on success, `{"description": null, "error": "..."}` on empty text or failure. ✓
- Entire Gemini call wrapped in a broad `except Exception`, never raises 500. ✓

---

## PART C: Frontend

**ReportWizardContext** — adds `selectedCategory`, `selectedSubcategory`, `severity`, `description`, `affected` with their setters (`setCategory`, `setSubcategory`, `setSeverity`, `setDescription`, `setAffected`). `setCategory` clears `selectedSubcategory`. `resetWizard` resets all five new fields. All step-1 fields (`photos`, `aiResult`, `aiLoading`, `aiError`, `addPhotos`, `removePhoto`, `setAiResult`, `setAiLoading`, `setAiError`) are unchanged. ✓

**Step2Details.jsx** — file exists at `frontend/src/pages/report-v2/Step2Details.jsx`.

- **5 category tiles** rendered from `Object.keys(CATEGORIES)` (which has exactly 5 keys: roads, streetlights_property, public_safety, garbage, environment), each with a lucide icon from `ICON_MAP`. ✓
- **Subcategory chips** shown only when a category is selected; changing category clears subcategory via `setCategory` in context. AI subcategory is pre-selected only if it belongs to the chosen category (validated via `validSubs.includes(aiSub)`). ✓
- **Severity segmented control** — 3 options: `minor`/`serious`/`dangerous`. ✓
- **Dangerous warning note** — shown when `severity === 'dangerous'`. ✓
- **Description textarea** — 500-char max enforced via `slice(0, 500)`, counter shown. ✓
- **"Help me write" button** — calls `describeReport`, 429 sets 2-minute `retryAfter`, countdown ticker re-evaluates `describeButtonDisabled`; on failure keeps user's text and shows inline error. ✓
- **Affected multi-select chips** — 6 options (motorbikes, pedestrians, vehicles, cyclists, school_area, public_transport). ✓
- **Footer** — "Next: location →" disabled until `selectedCategory && selectedSubcategory && severity`. Navigates to `/report/v2/location`. ✓
- **Back arrow** navigates to `/report/v2` (step 1), preserving context. ✓
- All choices saved in context. ✓

**Step3Placeholder.jsx** — exists, shows back arrow to `/report/v2/details`, 3-green progress bar, `step3ComingNext` i18n key. ✓

**App.jsx** — `/report/v2/details` → `Step2Details` (protected); `/report/v2/location` → `Step3Placeholder` (protected). ✓

**api/reports.js** — `describeReport` function added, POSTs to `/reports/describe`. ✓

**i18n.js** — all required strings present: `tooManyTries`, `category`, `whatExactly`, `howSerious`, `descriptionOptional`, `whoAffected`, `severityMinor`, `severitySerious`, `severityDangerous`, `dangerousWarning`, `descriptionPlaceholder`, `helpMeWrite`, `nextLocation`, `describeError`, all 6 `affected*` keys, `step3ComingNext`. All have `en` and `np` values. ✓

---

## PART D: Fixes

**pb-safe** — no occurrences in `frontend/src/pages/report-v2/` (grep returned empty). Both `Step1Photo.jsx` and `Step2Details.jsx` footers use `pb-[env(safe-area-inset-bottom)]`. ✓

**Stale AI card flash** — `setAiResult(null)` is called synchronously before the async `run()` function at `Step1Photo.jsx:182`. ✓

**429 handling on "Try again"** — `Step1Photo.jsx` catches `err?.response?.status === 429`, sets `retryAfter(Date.now() + 120000)`, passes `retryAfter` and `retryNow` to `AiCard`, which disables the button and shows `tooManyTries`. Interval ticker resets every second. ✓

---

## Verdict

No blockers found. All requirements are met.
