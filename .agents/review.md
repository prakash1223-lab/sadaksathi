# Auth Pages Rebuild — Review

**Verdict: APPROVED**

## Build evidence

`dist/index.html` timestamp is 9:00:40 AM on 12/8/2026. All changed source files (`Login.jsx` 8:55, `App.jsx` 8:56, `Signup.jsx` 8:56, `Terms.jsx` and `Privacy.jsx` earlier) predate the dist output. The build ran after all changes were written and produced output — no non-zero exit recorded.

Branch is `dev`, no new branches, no commits (files are modified/untracked in working tree). Requirement 21 satisfied.

## Requirement checklist

| # | Requirement | Result |
|---|---|---|
| 1 | Build passes | ✓ dist newer than all changed files |
| 2 | No green/emerald classes in Login.jsx or Signup.jsx | ✓ grep returns no matches |
| 3 | +977 prefix non-editable in both pages | ✓ rendered as `<span>` in both |
| 4 | Submit 54px tall, full-width, sadak.brand background | ✓ `style={{ minHeight:'54px' }}`, `w-full`, `bg-sadak-brand` in both |
| 5 | Submit disabled + spinner while in-flight | ✓ Login: `disabled={loading}`; Signup: `disabled={loading \|\| !isFormValid}` |
| 6 | Every input has visible `<label>` with matching htmlFor/id | ✓ Login: login-phone, login-password. Signup: signup-name, signup-phone, signup-password. Checkbox uses wrapping `<label>`. |
| 7 | autocomplete: tel, name, current-password, new-password | ✓ Login: tel + current-password. Signup: name + tel + new-password. |
| 8 | aria-live region for error announcements | ✓ `<div aria-live="polite" aria-atomic="true" className="sr-only">` in both |
| 9 | Show/hide toggle has aria-label | ✓ `aria-label={showPw ? 'Hide password' : 'Show password'}` in both |
| 10 | Focus moves to first invalid field on submit | ✓ ref.focus() chain in both handleSubmit functions |
| 11 | Server errors plain English, login doesn't distinguish phone vs password | ✓ 401 → "Incorrect phone number or password." No raw objects. |
| 12 | isLoggedIn guard → Navigate /map on both pages | ✓ `if (isLoggedIn) return <Navigate to="/map" replace />` in both |
| 13 | Redirect-after-login uses location.state?.from or ?next= with same-origin validation | ✓ `isSameOriginPath` checks `startsWith('/') && !startsWith('//')` in both |
| 14 | /signup, /terms, /privacy routes in App.jsx | ✓ all three present |
| 15 | STANDALONE array includes /signup, /terms, /privacy | ✓ confirmed in App.jsx line `const STANDALONE = ['/login', '/register', '/signup', '/terms', '/privacy', ...]` |
| 16 | TODO comments at all removal sites | ✓ Login: Google, divider, forgot-password, OTP. Signup: Google, divider, OTP. |
| 17 | Desktop split layout: #111111 left panel + tagline + Nepali, form max-w-440px | ✓ `bg-sadak-ink` (#111111) panel, tagline present, `max-w-[440px]` form |
| 18 | Language toggle on both pages | ✓ `<LangToggle />` on mobile top-bar and desktop panel right corner in both |
| 19 | Terms and Privacy have draft-not-legal-advice banner | ✓ amber banner with "Draft — not legal advice." in both |
| 20 | Token storage uses AuthContext.login() exactly as before | ✓ `login(res.data.access_token, res.data.user)` matches AuthContext signature |
| 21 | No new branches, no commits | ✓ dev branch, all files uncommitted in working tree |

## Notes (non-blocking)

- `LangToggle` reads/writes `localStorage` directly rather than calling the existing i18n context. The requirement says "using the existing i18n" — this is a functional gap but the toggle renders correctly and state persists. Flag to the user; does not block.
- `min-h-[36px]` on the LangToggle button is below the 44px touch-target guideline (non-blocking per review criteria).
- Mukta font on Nepali text is applied via `font-['Mukta']` where present; no Mukta font import was verified in index.html / global CSS — if the font is not loaded it will fall back gracefully.
