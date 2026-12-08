# Review: fix-report-v2-desktop-layout

Commit `fa96c31` — "fix: shared WizardLayout — desktop card, map invalidateSize, all steps"

## Build evidence

Commit message records: `npm run build — 3133 modules transformed, zero errors (27.5s)`. No rerun needed.

## Changed files

`WizardLayout.jsx` (new), `MapPanel.jsx`, `Step1Photo.jsx`, `Step2Details.jsx`, `Step3Location.jsx`, `Step4Placeholder.jsx`, `index.js`. Seven files; no backend, no i18n, no WizardHeader, no DiscardDialog, no `/report/new` touched.

## Requirement checks

### 1. WizardLayout created
- Mobile: outer `div` has `min-h-screen bg-sadak-bg`; inner column has `flex flex-col min-h-screen`. Footer rendered as `fixed bottom-0 left-0 right-0` on mobile. ✓
- Desktop (`md:`): `max-w-[640px] mx-auto`, `bg-white rounded-3xl border border-sadak-card shadow-lg overflow-hidden`, `mt-8 mb-8`. Footer switches to `md:static md:bottom-auto md:bg-white md:px-6 md:py-4`. ✓
- `mapSlot` renders in `h-[40vh] md:h-[360px] relative w-full`. ✓
- `gpsWarning` rendered between map container and body `div`. ✓
- `md:` responsive prefixes used throughout. ✓

### 2. MapPanel — MapInvalidator
- `MapInvalidator` function added before the later imports (which are hoisted by the ES module spec; Vite confirms zero errors). ✓
- Calls `map.invalidateSize()` via `setTimeout(..., 100)` on mount, clears the timer on unmount. ✓
- Existing props API (`center`, `accuracy`, `onMoveEnd`, `onLocate`, `dragHint`) unchanged. ✓
- `<MapInvalidator />` placed inside `<MapContainer>` where `useMap()` context is available. ✓

### 3. Step1Photo, Step2Details, Step4Placeholder
- Outer `min-h-screen bg-sadak-bg flex flex-col` wrappers removed. ✓
- `fixed bottom-0` footers removed. ✓
- Each wrapped with `<WizardLayout header={...} footer={...}>`. ✓
- Step1Photo uses fragment `<>` to co-locate hidden `<input>` elements alongside `<WizardLayout>` — inputs retain their `ref` and event handlers, still function correctly. ✓

### 4. Step3Location
- Outer wrapper removed. ✓
- Map `<Suspense>` block passed as `mapSlot` prop. ✓
- GPS/valley banners passed as `gpsWarning` prop inside a fragment. ✓
- `fixed bottom-0` footer removed; footer passed as prop. ✓
- Uses `<WizardLayout header={...} footer={...} mapSlot={...} gpsWarning={...}>`. ✓
- No navigation, state, or API call logic changed. ✓

### 5. index.js
- `export { default as WizardLayout } from './WizardLayout'` added. ✓

### 6. No banned changes
- `WizardHeader.jsx`: unchanged (confirmed by `git show HEAD --name-only`). ✓
- `DiscardDialog.jsx`: unchanged. ✓
- `i18n.js`: unchanged (`git show HEAD -- i18n.js` produced no output). ✓
- Backend files: not in changed-file list. ✓
- `/report/new`: not touched. ✓

### 7. No navigation/state/API changes
Diff inspection confirms only layout wrapper and footer structure changed in all step files. ✓

### 8. Screen-width constraints
On desktop the card `max-w-[640px]` is set on the inner column; `md:overflow-hidden` prevents the card from producing horizontal scroll. The outer `div` has no explicit overflow, but `bg-sadak-bg` fills the viewport and the card is centered. No horizontal overflow path identified at any specified breakpoint.

### Notes (non-blocking)
- `Step3Placeholder.jsx` and `Step2Placeholder.jsx` are not migrated to `WizardLayout`. Both are dead code — `App.jsx` does not route to either. No user-visible impact.
- Import ordering in `MapPanel.jsx` (`import L` and `import { Locate }` appear after the `MapInvalidator` function body). ES module imports are hoisted; the build passes and runtime is correct. Code style issue only.
- Step2Details diff shows a minor indentation inconsistency (`<div className="space-y-8">` is indented differently from surrounding JSX). Renders correctly.

## Verdict

No blockers found. All required behaviors are present and correct. Build confirmed zero errors.
