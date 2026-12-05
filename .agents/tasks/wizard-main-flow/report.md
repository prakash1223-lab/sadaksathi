# Wizard Main Flow — Change Report

## Files changed

### `frontend/src/App.jsx`
- Moved wizard route from `/report/v2` to `/report/new` (the route element, its children, and the `isStandalone` check).
- Added `<Navigate>` redirects from `/report/v2`, `/report/v2/details`, `/report/v2/location`, and `/report/v2/review` to their `/report/new` equivalents so old links still work.
- Moved old `ReportForm` route from `/report/new` to `/report/legacy` (not linked from anywhere — rollback escape hatch only).

### `frontend/src/components/home/BottomNav.jsx`
- Updated `startsWith('/report/v2')` guard to `startsWith('/report/new')` so the bottom nav stays hidden during the wizard.
- Updated comment text accordingly.

### `frontend/src/pages/report-v2/Step1Photo.jsx`
- Internal navigation: `/report/v2/details` → `/report/new/details`.

### `frontend/src/pages/report-v2/Step2Details.jsx`
- Internal navigation: `/report/v2` → `/report/new`, `/report/v2/location` → `/report/new/location`.

### `frontend/src/pages/report-v2/Step3Location.jsx`
- Internal navigation: `/report/v2/review` → `/report/new/review`, `/report/v2/details` → `/report/new/details`, `/report/v2` → `/report/new`.

### `frontend/src/pages/report-v2/Step3Placeholder.jsx`
- Internal navigation: `/report/v2` → `/report/new`.

### `frontend/src/pages/report-v2/Step4Placeholder.jsx`
- Internal navigation: `/report/v2/location` → `/report/new/location`, `/report/v2` → `/report/new`.

### `frontend/src/pages/report-v2/Step4Review.jsx`
- Internal navigation: `/report/v2/location` → `/report/new/location`, `/report/v2` → `/report/new`, `/report/v2/details` → `/report/new/details`.
- Emergency banner: replaced `{t('emergencyBanner')}` plain string with inline JSX that wraps **100**, **101**, and **102** in `<strong>` tags (both English and Nepali variants).

### `frontend/src/pages/report-v2/WizardLayout.jsx`
- Internal comment/reference: `/report/v2` → `/report/new`.

## Remaining `/report/v2` references and why they were left

All remaining `/report/v2` occurrences are in `App.jsx` only:
- `<Route path="/report/v2" element={<Navigate to="/report/new" replace />} />` — intentional redirect
- Same for `/report/v2/details`, `/report/v2/location`, `/report/v2/review`
- One comment line explaining the redirect

No user-facing link points to `/report/v2` or `/report/legacy`.

## Links to old form

All existing links to `/report/new` throughout the codebase (Navbar, Hero, CtaBanner, BottomNav, MapView, Home, MyReports, Profile, Leaderboard) now land on the **wizard** because the wizard was moved to that path. No changes were needed in those files — the route remap is enough.

## Build result

`npm run build` from `frontend/` — **succeeded** (3134 modules, ✓ built in ~29s).  
One chunk-size warning (index bundle > 500 kB) — pre-existing, not introduced by this change.
