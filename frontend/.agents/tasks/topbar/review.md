# Shared TopBar — second pass

All four blocking concerns from the previous pass have been resolved. The double navigation bars on AdminDashboard, MyReports, and Settings (mobile) are gone — zero `<header>` elements remain in any of the nine target pages. The hardcoded "You have N new notification(s)!" toast now routes through `t('newNotifications', lang)` with both English and Nepali strings in i18n.js.

**Watch for:** No new blocking concerns. The duplicate `logOut` key in i18n.js (lines 117 and 209) is pre-existing and harmless since both entries are identical strings.

**Verdict**: APPROVED

---

## High-level view

TopBar is fully implemented per spec across all nine target pages (Landing, MapView, Leaderboard, ReportDetail, MyReports, Profile, Settings, AdminDashboard, Explore). No excluded page (Login, Register, Signup, Terms, Privacy, /report/new\*) carries TopBar. App.jsx has no Navbar import or conditional render; BottomNav continues managing its own visibility.

NotificationBell carries the full polling/unread/mark-read logic from Navbar.jsx with `{n}` interpolation in the i18n toast string. All new and moved strings go through `t()`.

MapView's outermost container is `height: 100vh; flex-col`. TopBar is the first child and `flex-1 overflow-hidden` fills the rest, so the map area takes exactly the remaining viewport with no page scroll. TopBar is `z-[500] sticky top-0`; its dropdowns sit at `z-[600]` within that stacking context. The `.leaflet-container { z-index: 1 }` rule in `index.css` confines the Leaflet layer stack inside a low stacking context, so TopBar and its menus open above the map correctly.

The mobile drawer covers nav links, language toggle, and login/signup for logged-out users, matching the spec exactly. For logged-in mobile users the avatar button (always visible alongside the bell and hamburger) provides access to profile, settings, and logout.

---

<details>
<summary>Issues (0)</summary>

No open issues.

</details>

---

<details>
<summary>Details</summary>

### Previous issues resolved

All four items from the prior CHANGES_REQUESTED pass are confirmed fixed:

- **AdminDashboard double bar**: the internal `<header>` with the "SadakSathi | Admin" brand and standalone logout button has been removed. AdminDashboard now renders `<TopBar />` as its only navigation element.
- **MyReports double bar**: the back-to-Profile button, page title, and "Report an issue" CTA that formed the internal header have been removed. The page renders `<TopBar />` at the top and leads directly into the report card list.
- **Settings mobile double bar**: the `lg:hidden sticky top-0` secondary header (back arrow + "Settings" label) has been removed. Settings renders only `<TopBar />` on all viewport sizes.
- **Hardcoded toast string**: `setToast(t('newNotifications', lang).replace('{n}', diff))` replaces the inline English string. The `newNotifications` key exists in i18n.js with both `en` and `ne` values using the `{n}` placeholder.

### Build and file cleanup

The dist/ directory timestamp (1:00 PM, after all changes at ~12:57 PM) confirms `npm run build` succeeded. Navbar.jsx (302 lines) and Header.jsx (114 lines) are deleted; no remaining source file imports either.

</details>

---

<details>
<summary>Files changed</summary>

| File | What changed |
|------|-------------|
| `src/components/TopBar.jsx` | New shared top bar (logo, desktop nav, language toggle, notification bell, avatar dropdown, mobile drawer) |
| `src/components/NotificationBell.jsx` | Extracted from Navbar.jsx; full polling/unread/mark-read logic, all strings via i18n |
| `src/components/Navbar.jsx` | Deleted |
| `src/components/home/Header.jsx` | Deleted |
| `src/App.jsx` | Removed Navbar import and conditional render; added Explore route |
| `src/i18n.js` | Added TopBar/NotificationBell/Explore translation keys including `newNotifications` |
| `src/index.css` | Added `.leaflet-container { z-index: 1 }` and `--nav-h` CSS variable |
| `src/pages/Landing.jsx` | Replaced Header.jsx with TopBar |
| `src/pages/MapView.jsx` | Replaced inline header with TopBar; map fills remaining viewport height |
| `src/pages/ReportDetail.jsx` | Added TopBar; pre-existing mobile nav removed |
| `src/pages/Leaderboard.jsx` | Added TopBar |
| `src/pages/Explore.jsx` | New page with TopBar |
| `src/pages/MyReports.jsx` | Added TopBar; prior internal header removed |
| `src/pages/Profile.jsx` | Added TopBar |
| `src/pages/Settings.jsx` | Added TopBar; prior mobile-only header removed |
| `src/pages/AdminDashboard.jsx` | Added TopBar; prior internal admin header removed |
| `src/components/home/BottomNav.jsx` | Added /explore to SHOW_PATHS |

Full diff: `git -C <repo-root> diff HEAD`

</details>
