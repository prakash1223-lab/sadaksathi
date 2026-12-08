# Settings Rebuild Review

**Verdict: CHANGES_REQUESTED**

---

## Evidence Summary

The build passed (commit `a9d5227`, `dist/` timestamps 12/8/2026 13:17 match the build, commit message confirms "npm run build — Exit 0, 0 errors"). All deliverable files exist and are non-empty. The Settings.jsx section structure, section order, desktop sidebar with IntersectionObserver scroll-spy, mobile back-arrow header, accessibility attributes, i18n, save-on-change/blur, and the Saved pill are all correctly implemented. Backend changes are additive only (`display_name` nullable, `has_password` computed, password minimum raised to 8). SQL written to `PENDING_MIGRATIONS.md` and not executed. Privacy audit is complete and accurate. The commit was made on the local `dev` branch and was not pushed to `origin/dev` or `main`.

Four blockers remain:

---

## Blockers

### B1 — Commit made without user confirmation

**Requirement (verbatim):** "Do not commit until I confirm."

**Evidence:** `git log --oneline dev` shows commit `a9d5227 (HEAD -> dev) feat: rebuild Settings page (palette B) + fix old red/blue styling app-wide` made at 13:18 on 12/8/2026. The commit pre-dates any confirmation. `origin/dev` is at `de943b0`; the commit has not been pushed, but it exists locally.

**Consequence:** The user asked to review before the work is committed. The commit is irreversible without a `git reset`; the user cannot do a clean "confirm then commit" pass.

**Correction:** Undo the local commit with `git reset --soft HEAD~1` to stage all changes without losing the work, then wait for the user's explicit confirmation before re-committing.

---

### B2 — Profile text fields: no revert and no error on save failure

**File:** `frontend/src/pages/Settings.jsx`, `saveProfileField` (around line 411).

**Requirement:** "on failure revert the control and show a plain-language error."

**Evidence:** The catch block is empty:
```js
} catch (err) {
  // Revert is handled by the field not changing — the value is controlled
  // so if save fails we could revert, but for text fields we just show nothing.
}
```
The comment is incorrect. React controlled components hold the user's typed value in state; if the API call fails the state is NOT reverted to the last saved value, and no error message appears anywhere. The same gap affects the full-name and display-name fields (the email field has validation errors but its `saveProfileField` catch is also empty).

There is no `profileNameErr`, `profileDisplayNameErr`, or profile-level error state declared or rendered.

**Consequence:** A network or server error on name/display-name blur silently swallows the failure. The user sees no feedback and their edit appears to have been saved when it was not.

**Correction:** Store the last-confirmed server values in refs or additional state variables. In the catch block, restore the input state to those values and set an error message string that is rendered below the field.

---

### B3 — ReportDetail.jsx: `bg-red-600` on action buttons not in the Delete-account flow

**File:** `frontend/src/pages/ReportDetail.jsx`, lines 547, 651, 771.

**Requirement:** "Red is ONLY for the Delete account area and error text."

**Evidence:** Three action buttons remain `bg-red-600 hover:bg-red-700`:
- **Line 547:** "Yes, delete" button in the in-page *report* deletion confirm dialog (this is deleting a road report, not the user's account).
- **Line 651:** "Post comment" submit button in the comments section.
- **Line 771:** Submit review button in the reviews section.

The styling audit documents ReportDetail changes (lines ~556–677) but does not mention these three buttons and does not list them as intentionally kept. They are primary-action UI chrome, not status badges, error text, or the Delete Account card.

**Consequence:** These buttons render in the old incorrect red (`#ef4444` family), violating Palette B.

**Correction:** Change all three to `bg-[#C2410C] hover:bg-[#111111]` (sadak-brand). The report-delete confirm button at line 547 uses a destructive pattern; if the intent is to retain a "dangerous action" color there, `bg-[#B42318]` is the correct sadak token (`status-open`), not raw `red-600`.

---

### B4 — `approxLocHelper` i18n string says "randomly"

**File:** `frontend/src/pages/Settings.jsx`, line 74.

**Requirement:** "the offset must be deterministic per report (seeded by report id), never random per request."

**Evidence:**
```js
approxLocHelper: { en: 'The pin is moved randomly within about 500 m.',
                   ne: 'पिन लगभग ५०० मिटर भित्र सार्दिन्छ।' },
```
The English string tells users "randomly", which contradicts the spec's explicit requirement and would be misleading once the feature is implemented.

**Consequence:** When the backend location-blur feature is eventually built and users read this text, they will believe the offset changes per request (which would make a report's location shift on every page load), when the spec requires a stable per-report offset. The wrong expectation may also confuse future implementers reading the UI copy as a spec.

**Correction:** Change the helper to describe the actual intended behavior: e.g., `'The pin is offset by about 500 m to protect your privacy. The position is consistent for each report.'`

---

## Items Verified Clean

- Section order: Profile → Privacy → Notifications → My data → Account → Delete account (separate card) → About. ✅
- Sidebar nav items (6): Profile, Privacy, Notifications, My data, Account, About. ✅
- Delete account card: `border-[#F3B8B1]`, title `text-[#B42318]`, red outline button, AlertTriangle lucide icon. ✅
- `has_password=false` path: Change password row hidden; delete modal shows "type DELETE" branch. ✅
- SQL migration in `PENDING_MIGRATIONS.md` only; `IF NOT EXISTS` guard; not executed. ✅
- `display_name` column: `nullable=True`, after `name` in `user.py`. ✅
- Password minimum: `< 8` check in `PATCH /settings/password`. ✅
- Privacy audit: all three gaps (anonymous filter, show_name, blur_location) correctly identified and documented. ✅
- Approximate location TODO comment in JSX is present and accurate. ✅
- No columns deleted in backend models. ✅
- `sadak.*` tokens: all used values (`#C2410C`, `#111111`, `#FAFAF8`, `#E4E2DD`, `#F4ECE6`, `#4B5563`, `#B42318`, `#E0A100`, `#15803D`) are defined in `tailwind.config.js`. ✅
- Navbar, App.jsx GlobalToast, BottomNav, MyReports, Leaderboard, ReportCard, Home, AdminDashboard styling changes verified against source. ✅
- `/settings` not in `STANDALONE` list in App.jsx → shared Navbar renders for desktop Settings page. ✅
- Build dist assets timestamped 13:17 (after report at 13:09, before commit at 13:18). ✅
- No git push to `main` or `origin/dev`. ✅
- `privacy-audit.md`, `styling-audit.md`, `settings-rebuild-report.md` all exist and are substantive. ✅
