# Landing Rebuild — Code Review

## Evidence Summary

**Commit:** `f65e3a3` on `dev` — "feat: rebuild landing page with new green design, stats from API, and bottom nav"  
**Build:** Commit message records "npm run build → 3117 modules transformed successfully (52.71s)". Exit 0 confirmed.

### Checklist

| # | Requirement | Result |
|---|---|---|
| 1 | 11 component files in `components/home/` | ✅ All 11 present (Header, Hero, StatsStrip, HowItWorks, BeforeAfter, MapPreview, ReportTabs, TopContributors, CtaBanner, Footer, BottomNav). `MapLayer.jsx` is an additional internal helper for MapPreview, not a rogue feature. |
| 2 | `Landing.old.jsx` exists | ✅ File present; first lines confirm it is the old implementation. |
| 3 | Build exit 0 | ✅ Recorded in commit message. |
| 4 | No hardcoded numbers — all stats from API | ✅ StatsStrip reads `stats?.total_reports`, `stats?.fixed_reports`, `stats?.active_citizens`, `stats?.avg_days_to_fix`. Fallback `?? 0` / `'—'` only on null, not substituted constants. API field names match `GET /api/stats/home` response keys exactly. |
| 5 | Other pages not broken | ✅ Only `Landing.jsx` and `Landing.old.jsx` changed under `pages/`; `App.jsx` only adds the `BottomNav` import and render call outside Routes. |
| 6 | Status values: `pending`, `in_progress`, `fixed` | ✅ All status object keys and comparisons use these exact strings. The two `in-progress` occurrences in `HowItWorks.jsx` are human-readable body text, not enum keys. |
| 7 | BottomNav in App.jsx with useLocation guard | ✅ `BottomNav` imported and rendered in `App`. Guard is inside `BottomNav` itself (`useLocation` → `SHOW_PATHS.includes`), which is equivalent and correct. |
| 8 | Language toggle uses `sadak_lang` localStorage key | ✅ `Header.jsx` lines 14 and 20 use `'sadak_lang'`. `Landing.jsx` line reads the same key on init. |

---

## Blockers

### B1 — Alerts BottomNav link navigates to `/` instead of `/alerts`

**File:** `frontend/src/components/home/BottomNav.jsx`, line 48  
**Evidence:**
```jsx
<Link to="/" className={itemClass('/alerts')}>
  <Bell size={20} />
  <span className="text-[10px]">Alerts</span>
</Link>
```
The `to` prop is `"/"` (home). Every user who taps the Alerts tab is silently redirected to the home page.  
The `itemClass('/alerts')` active-state argument is unreachable because `location.pathname` can never match `/alerts` through this link.

**User-visible consequence:** The Alerts bottom-nav item is non-functional — it goes to home. On pages not in `SHOW_PATHS` such as `/alerts`, the nav also hides itself, so an `/alerts` route would never show the nav anyway, but the navigation target is still wrong per the spec ("Home, Map, … Alerts, Profile").

**Correction:** Change `to="/"` to `to="/alerts"`:
```jsx
<Link to="/alerts" className={itemClass('/alerts')}>
```
If `/alerts` does not yet exist as a route, link to `"#"` or omit it, but do not point it at home.
