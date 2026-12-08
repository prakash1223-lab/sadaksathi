# Step 2 Fixes — Review

Commit: `2714d4db` · 4 files changed · `backend/routes/reports.py`, `WizardHeader.jsx`, `Step2Details.jsx`, `i18n.js`

## Item 1 — AI subcategory normalization (backend + frontend)

**Backend (`backend/routes/reports.py`):** After calling `analyze_civic_photo_bytes`, the new block normalizes `category` and `subcategory` via `_normalize_key` (strip, lowercase, spaces→`_`, hyphens→`_`) and validates against `_CATEGORIES`. Matching keys are written back to `result`; mismatches are set to `None`. Both unknown-category and unknown-subcategory paths emit `_logger.warning(...)`. `_CATEGORIES` in `categories.py` stores `subtypes` as a list of plain strings, so the `in` membership test is correct.

**Frontend (`Step2Details.jsx` lines 83–100):** `normalizeKey` applies the same transformation to `aiResult.category` and `aiResult.subcategory` before the pre-selection guard. Subcategory is pre-selected only if `validSubs.includes(aiSub)`. ✓

## Item 2 — "Help me write" gating

`handleHelpMeWrite` early-returns on `!selectedCategory` only (line 129). The `disabled` prop is `describeButtonDisabled || !selectedCategory` (line 313). `title={!selectedCategory ? t('helpMeWriteDisabledTitle') : undefined}` (line 314) renders a native browser tooltip "Choose a category first" / Nepali equivalent. ✓

## Item 3 — Header layout

`WizardHeader.jsx` rewritten to a single `flex` row: `[ArrowLeft | 44px spacer] [h2 flex-1 text-center] [N/4 span] [X button]`. All elements are `shrink-0` except the title. `onBack` is optional; omitting it renders `<div className="w-11 shrink-0" />`. Progress bar below, `s <= step` segments filled green. `Step2Details` now uses `WizardHeader step={2} onBack={() => navigate('/report/v2')}`. `Step1Photo` already used `WizardHeader` without `onBack` (unchanged by this commit, correct for step 1). ✓

## Item 4 — Hint above footer

`!canProceed` block (lines 357–367) renders `<p className="text-sm text-sadak-muted text-center mb-2">` with one of three branches:
- `selectedCategory && !selectedSubcategory` → `hintChooseExactly`
- `selectedSubcategory && !severity` → `hintChooseSeverity`
- `!selectedCategory` → `hintChooseExactly`

The fourth state (`selectedCategory && selectedSubcategory && !severity` while `!canProceed`) is covered by the second branch because if `selectedSubcategory` is set, `selectedCategory` must be set (the context's `setCategory` clears subcategory), so the first branch is false and the second fires. All reachable `!canProceed` combinations produce a message. ✓

Both keys have English + Nepali in `i18n.js`. ✓

## Item 5 — Severity selected colors

`SEVERITY_SELECTED_STYLES` map (lines 170–174):
- `minor`: `backgroundColor: '#E5E7EB', color: '#374151'` ✓
- `serious`: `backgroundColor: '#FFF1CC', color: '#7A5200'` ✓
- `dangerous`: `backgroundColor: '#FDE7E5', color: '#8A1C12'` ✓

Applied via `style={selected ? SEVERITY_SELECTED_STYLES[opt.key] : {}}` as inline styles, overriding Tailwind background and text classes. ✓

## Constraints

- `/report/new` untouched — diff confirms no changes outside the four listed files. ✓
- `npm run build` exited 0 (3127 modules, zero compile errors) per commit message. ✓
- No `pb-safe` class in any report-v2 file — confirmed with `grep`. ✓

## Verdict

No blockers found.
