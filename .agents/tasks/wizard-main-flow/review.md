# Wizard promoted to main flow at `/report/new`

The wizard previously living at `/report/v2` is now the primary report entry point at `/report/new`. The old `ReportForm` is parked at `/report/legacy` without any inbound links. Four `<Navigate replace>` redirects in `App.jsx` preserve `/report/v2` deep links. The `isStandalone` guard and `BottomNav` hide-guard were updated in tandem. Emergency number bolding (100, 101, 102) in Step 4 was part of the same commit.

**Watch for:** The route remap strategy means files that already linked to `/report/new` — Hero, CtaBanner, Navbar, MapView, Profile, MyReports — now land on the wizard without appearing in the diff. The review confirms each was checked. One dead import (`Step4Placeholder`) remains in `App.jsx` with no mounted route.

**Verdict**: APPROVED

---

## High-level view

The route move is a path-string swap in `App.jsx` plus a find-and-replace across wizard-internal `navigate()` calls. No component logic changed. The redirect set covers all four wizard sub-paths, so deep-linked `/report/v2/*` URLs continue to work.

External entry points (Hero, CtaBanner, BottomNav, MapView, Navbar, Profile, MyReports) already navigated to `/report/new`, which previously pointed to `ReportForm`. With the wizard at that path, they now reach the wizard without source changes. The diff confirms no old-path string survives outside `App.jsx`'s redirect block.

`App.jsx` imports `Step4Placeholder` but mounts no route for it. The import is a confirmed dead symbol — not a runtime risk, but it misleads readers about which steps are live.

<details>
<summary>Issues (1)</summary>

1. **Dead import — `Step4Placeholder`** — `App.jsx` imports `Step4Placeholder` from `./pages/report-v2` but mounts no route for it. Remove the import (and the file if it has no other purpose) to avoid misleading future readers about which steps are active.

</details>

<details>
<summary>Details</summary>

## Dead import in App.jsx

`App.jsx` imports `Step4Placeholder` alongside the four live step components (`Step1Photo`, `Step2Details`, `Step3Location`, `Step4Review`), but no `<Route>` in the file references it. The import survived the route-cleanup pass. It won't cause a build failure or runtime error, but it will generate a lint warning and implies to any reader that there is a placeholder route when there isn't.

## External entry points confirmed

Spot checks on the files not in the diff:

- **Hero.jsx**: `goReport = () => navigate(isLoggedIn ? '/report/new' : '/login')` — confirmed.
- **CtaBanner.jsx**: same pattern — confirmed.
- **BottomNav.jsx**: `goProtected('/report/new')` on the center Plus button — confirmed (its `startsWith` guard was also updated in the diff).
- **MapView.jsx**: `navigate(isLoggedIn ? '/report/new' : '/login')` on the FAB — confirmed.
- **Navbar.jsx**: `{ path: '/report/new' }` in the nav config — confirmed.
- **Profile.jsx**: `<Link to="/report/new">` — confirmed.
- **MyReports.jsx**: two `<Link to="/report/new">` (header button and empty-state CTA) — confirmed.

No `/report/v2` or bare `/report` string appears in any of these files.

## Emergency number bolding

The diff replaces `{t('emergencyBanner')}` with inline JSX that branches on `lang`. Both the English and Nepali branches wrap the three numbers in `<strong>` tags. The Nepali branch uses Devanagari numeral forms (१००, १०१, १०२) consistent with the surrounding text. Confirmed at Step4Review.jsx lines 258–268.

</details>

---

<details>
<summary>File map</summary>

| File | Change |
|---|---|
| `.agents/tasks/wizard-main-flow/report.md` | New coder change report (task artifact) |
| `frontend/src/App.jsx` | Wizard route moved to `/report/new`; four `/report/v2` redirects added; `ReportForm` moved to `/report/legacy`; `isStandalone` guard updated |
| `frontend/src/components/home/BottomNav.jsx` | `startsWith` hide-guard updated from `/report/v2` to `/report/new` |
| `frontend/src/pages/report-v2/Step1Photo.jsx` | Internal `navigate` target updated |
| `frontend/src/pages/report-v2/Step2Details.jsx` | Internal `navigate` targets updated (back and next) |
| `frontend/src/pages/report-v2/Step3Location.jsx` | Internal `navigate` targets updated (next, back, discard) |
| `frontend/src/pages/report-v2/Step3Placeholder.jsx` | Internal `navigate` target updated |
| `frontend/src/pages/report-v2/Step4Placeholder.jsx` | Internal `navigate` targets updated |
| `frontend/src/pages/report-v2/Step4Review.jsx` | Internal `navigate` targets updated; emergency banner numbers wrapped in `<strong>` |
| `frontend/src/pages/report-v2/WizardLayout.jsx` | Comment updated |

Full diff: `git -C <repo> diff HEAD~1...HEAD`

</details>
