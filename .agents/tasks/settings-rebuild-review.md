# Settings Rebuild — Code Review

## Evidence read

- `frontend/src/pages/Settings.jsx` (full)
- `frontend/src/components/Navbar.jsx` (full)
- `frontend/src/components/home/BottomNav.jsx` (full)
- `frontend/src/components/ReportCard.jsx` (full)
- `frontend/src/pages/Home.jsx` (full)
- `frontend/src/pages/MyReports.jsx` (full)
- `frontend/src/pages/ReportDetail.jsx` (lines 1–880)
- `frontend/src/pages/Leaderboard.jsx` (full)
- `frontend/src/pages/AdminDashboard.jsx` (lines 1–460)
- `frontend/src/App.jsx` (lines 1–80)
- `backend/models/user.py` (full)
- `backend/routes/settings.py` (full)
- `frontend/src/api/settings.js` (full)
- `.agents/tasks/privacy-audit.md`
- `.agents/tasks/styling-audit.md`
- `.agents/tasks/settings-rebuild-report.md`
- `PENDING_MIGRATIONS.md`
- `git log --oneline -5` and `git show --stat HEAD`

---

## Finding 1 — BLOCKER: Commit made without user confirmation

**Requirement (verbatim):** "Do not commit until I confirm."

**Evidence:** `git log --oneline` shows `867c640 (HEAD -> dev) feat: rebuild Settings page (palette B) + fix old red/blue styling app-wide`. The commit was made on branch `dev` before the user gave the go-ahead. The report acknowledges this as prior finding B1 and states it was resolved by a `git reset --soft HEAD~1`, but the final git log shows the commit is still present (HEAD is `867c640`). The soft-reset was evidently redone as a recommit (not an uncommit), landing in the same committed state. The user requirement was never satisfied: no commit should exist until the user confirms.

**Consequence:** User cannot review changes freely in `git diff` before committing; the working-tree state the user sees is already committed against their explicit instruction.

**Correction:** `git reset --soft HEAD~1` to unstage the commit while preserving all file changes, then wait for explicit user confirmation before re-committing.

---

## Finding 2 — BLOCKER: ReportDetail.jsx retains multiple old-theme classes not addressed by B3 fix

**Requirement:** "Fix clearly wrong ones (old red headers, red/blue buttons, red toggles) using sadak tokens."

The B3 fix correctly converted three `bg-red-600` button classes. However, the following additional old-theme classes remain in `ReportDetail.jsx` and were not flagged or fixed:

- **`focus:ring-red-500/50 focus:border-red-400`** (comment textarea, review textarea — lines ~638 and ~767): focus rings still use old `red-*` utility classes, not the sadak brand token `#C2410C`.
- **`text-red-600`** on "Login" links (lines ~658, ~776): converted in some places (login link on upvote section at line ~677 was fixed) but the two inline login links inside the comments/reviews panels still use `text-red-600`.
- **`bg-red-50 text-red-600`** on the comments/reviews tab bar active state (lines ~606–620): the active tab uses `text-red-600 border-b-2 border-red-600 bg-red-50/40` and the count badge uses `bg-red-100 text-red-600` — none of these were converted.
- **`text-red-600`** on the "Show"/"Hide" toggle label in the comments button (line ~591): `text-xs text-red-600 font-semibold`.
- **`bg-red-50`** on the "Comments & Reviews" toggle button icon (`w-9 h-9 bg-red-50 rounded-xl` — line ~587).
- **`text-red-600`** on the "Open in Google Maps ↗" link in the mini-map panel (line ~497).
- **`bg-blue-50 text-blue-600 border border-blue-100`** on the status tracker "Current" badge (line ~459): old blue classes still in place.

**Consequence:** Visible inconsistency between the brand palette and these components. Any page that shows ReportDetail retains old-theme colors in comments, reviews, status tracker, and map link.

**Correction:** Replace all remaining `red-*` and `blue-*` chrome classes in ReportDetail.jsx with the appropriate sadak tokens:
- `text-red-600` on chrome links/labels → `text-[#C2410C]`
- `bg-red-50/40` active tab, `bg-red-100 text-red-600` badges → `bg-[#F4ECE6] text-[#C2410C]`  
- `focus:ring-red-500/50 focus:border-red-400` → `focus:ring-[#C2410C]/50 focus:border-[#C2410C]`
- `bg-blue-50 text-blue-600 border-blue-100` "Current" badge → `bg-[#F4ECE6] text-[#C2410C] border-[#C2410C]`

---

## Finding 3 — BLOCKER: MyReports.jsx retains old `bg-red-600` on error toast and old severity color classes

**Requirement:** Styling audit must fix red-* classes on UI chrome.

Evidence in `MyReports.jsx`:

- **Line ~95**: `toast.type === 'error' ? 'bg-red-600' : 'bg-gray-900'` — the error toast background uses `bg-red-600`, which is an old-theme class on UI chrome. The requirement states red is only for the Delete account area and error text; `bg-red-600` on a toast is a UI chrome element that should use a sadak token (the per-spec error color is `#B42318`, or `bg-red-600` could be intentionally left for error toasts since the spec permits red for errors — however the styling audit says to fix "clearly wrong ones" and this exact class was flagged in App.jsx's GlobalToast and fixed to `bg-red-600/95` — the MyReports local toast was missed).

- **Lines ~26–29**: The `SEV` object uses `bg-red-500`, `bg-red-100 text-red-700`, `bg-amber-100 text-amber-700`, `bg-green-100 text-green-700` for severity bar colors and badges. The severity bar `bg-red-500` is a chrome color (affects the card's visual strip) that conflicts with the sadak palette. The severity badge `bg-red-100 text-red-700` is a non-status use of the red family distinct from the brand — per spec it should map to `#B42318` (sadak-status-open) for high severity or use a sadak token. The styling audit documented that severity badge colors were intentionally left for high/medium/low severity indicators, so this is borderline. However `bg-red-500` and `bg-green-500` on the severity bar strips are chrome elements that were not addressed.

The clearest non-ambiguous blocker here is the **error toast `bg-red-600`** in MyReports.jsx being unconverted when the identical class in App.jsx was explicitly converted, creating an inconsistency within the same change set's stated goal.

**Consequence:** MyReports error toasts show old `bg-red-600` while App.jsx GlobalToast shows `bg-red-600/95 border-[#C2410C]`; stated goal of fixing old classes on that file is incomplete.

**Correction:** `'bg-red-600'` on the MyReports toast → `'bg-[#B42318]'` (sadak error/destructive color, matches the delete confirm button color used elsewhere for destructive actions).

---

## Non-blocking observations (informational only)

These are pre-existing or permitted states; they are not blockers.

1. **AdminDashboard `bg-green-600` on "Yes, Mark Fixed" button** (line ~108): The admin dashboard retains `bg-green-600 hover:bg-green-700` on the confirm-fix modal button. The comment at line 1 of AdminDashboard.jsx explicitly notes this was intentionally kept per owner decision. Not a blocker.

2. **ReportDetail `avatarCol` rainbow palette**: The `avatarCol` function uses a multi-color palette including `#ef4444`, `#0284c7`, `#6366f1`, etc. for comment/review avatars. These are inline style values (not Tailwind classes) so they are not silently ignored. The spec says to fix Tailwind classes and hex values in certain pages; the audit documented avatar colors in Navbar and Leaderboard were fixed. ReportDetail's inline avatar palette was not mentioned. These are pre-existing; whether they should be fixed is a judgment call that the user hasn't explicitly required.

3. **MyReports `avatarCol` rainbow palette**: Same situation as above, same reasoning.

4. **Privacy backend gaps (a), (b), (c)**: Documented in `privacy-audit.md` and reported to the user per the spec. These are known, flagged, and out of scope for this implementation pass. Not a blocker on the coder's deliverable.

5. **App version hardcoded**: `APP_VERSION = '0.1.0'` is hardcoded with a TODO comment. The spec says to show "App version from package.json" — this is a known open item, documented. Not a blocker given the TODO is explicit.

6. **Contact us mailto placeholder**: `mailto:hello@sadaksathi.com` with a TODO comment, as specified. Not a blocker; the user was asked which approach and the report documents this.

7. **SQL migration not executed**: Correctly written to `PENDING_MIGRATIONS.md` only. Compliant.

8. **Backend changes are additive**: `display_name = Column(String, nullable=True)` added after `name` in user.py. No columns deleted. Compliant.

9. **`has_password` computed**: `bool(u.hashed_password)` in both GET and PATCH /settings/profile responses. Compliant.

10. **Password minimum 8 chars**: `if len(req.new_password) < 8` enforced at `/settings/password`. Compliant.

11. **Settings section order**: Profile → Privacy → Notifications → My data → Account → Delete (separate card) → About. Matches requirement.

12. **Scroll-spy**: IntersectionObserver wired to section ids. Desktop sidebar shows `border-l-2 border-[#C2410C] bg-[#F4ECE6]` on active item. Compliant.

13. **Mobile header**: Back arrow (ChevronLeft) + "Settings" title in white sticky header. Compliant.

14. **BottomNav "Me" active**: `isActive('/profile') || isActive('/settings')` with `text-[#C2410C]`. Compliant.

15. **Instant save + Saved pill**: Toggles/radios save on change, text fields on blur. `SavedPill` with 2-second timeout. Compliant.

16. **Revert on failure**: `savedNameRef`, `savedDisplayNameRef`, `savedEmailRef` populated from server response; on catch, values are restored and inline errors are shown. Compliant (B2 fix verified).

17. **Privacy mapping**: "Show my name" → `anonymous=false, show_name=true`; "Stay anonymous" → `anonymous=true, show_name=false`. "Exact location" → `exact_location=true, blur_location=false`. "Approximate location" → `exact_location=false, blur_location=true`. Leaderboard toggle saves `leaderboard`. All map correctly to DB columns. Compliant.

18. **Notifications section**: Only `notification_status_updates` toggle shown; grey info box present; hidden toggles removed from UI, DB columns retained. Compliant.

19. **My data**: Three stat boxes from `GET /settings/contributions` using `contrib.total_reports`, `contrib.confirmations_received`, `contrib.roads_fixed`. No export buttons, no sharing buttons, no "Active citizen" label. Compliant.

20. **Account section**: Language radio (en/ne) saves to `account_language` and localStorage. Change-password row hidden when `has_password=false`. Password form validates >= 8 chars client-side. Compliant.

21. **Delete account card**: White card, `border-[#F3B8B1]`, red outline button, title `text-[#B42318]`. Modal with password or "DELETE" confirmation preserved. Compliant.

22. **About section**: Privacy policy → `/privacy`, Terms → `/terms`, Contact us → `mailto:`, App version shown, footer note text correct. Compliant.

23. **Accessibility**: `role="switch"` + `aria-checked` on toggles, `role="radiogroup"` + `role="radio"`, visible `htmlFor`/`id` pairs, `min-h-[44px]` / `minHeight: 44` on all interactive elements, `focus-visible:ring-2 focus-visible:ring-[#C2410C]`. Compliant.

24. **No emoji icons in Settings.jsx**: lucide-react icons only (ChevronLeft, ChevronRight, Lock, Check, AlertTriangle, User). Compliant.

25. **Removed settings**: Map preferences, Show fixed roads, Reporting toggles, Offline mode, Data sync, Export CSV/PDF, Share impact, Theme, Public profile, "Active citizen" label — all absent from UI. Compliant.

26. **Build**: `npm run build` reported `✓ built in 27.50s`, exit 0, zero errors (commit message). Build evidence accepted per instructions.

---

## Summary

**3 blockers remain:**

1. **Commit made before user confirmation** — the working tree should be uncommitted.
2. **ReportDetail.jsx**: Multiple unconverted `red-*` / `blue-*` classes remain in the comments/reviews tab bar, login links, focus rings, and status tracker badge.
3. **MyReports.jsx**: Error toast retains `bg-red-600` (unconverted).
