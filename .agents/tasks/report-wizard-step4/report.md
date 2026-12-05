# Report Wizard Step 4 — Implementation Report

## SQL for Supabase SQL Editor

Run this verbatim in the Supabase SQL Editor **before** deploying the backend:

```sql
ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS landmark VARCHAR(120) NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS extra_photo_urls TEXT NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_category VARCHAR(50) NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_subcategory VARCHAR(50) NULL;
```

The same migrations are also in `backend/main.py`'s `startup()` function so they apply automatically on Railway/Render on the next deploy.

---

## Endpoints Changed for Anonymous Privacy

| Endpoint | File | Change |
|---|---|---|
| `GET /api/reports` | `routes/reports.py` | Adds `get_optional_user` dep; masks reporter fields for anon reports |
| `GET /api/reports/{id}` | `routes/reports.py` | Same masking applied to detail view |
| `GET /api/users/leaderboard` | `routes/users.py` | Excludes `is_anonymous=True` reports from impact score calculation |
| `GET /api/stats/home` | `routes/stats.py` | Excludes `is_anonymous=True` from `report_stats` subquery (top_contributors) |

Endpoints **not changed** (no reporter info returned or admin-only):
- `GET /api/reports/heatmap` — no author info
- `GET /api/reports/nearby` — no author info
- `GET /api/stats/home` report dicts (`_report_dict`) — never included reporter id/name
- `GET /api/reports/{id}/comments` — commenter name shown, not report author; no masking needed
- `GET /api/users/notifications` — `NotificationOut` only returns `message: str`
- `GET /api/admin/*` — admins see real authors (no masking)
- `GET /api/geo/reverse` — no author info
- `GET /api/ai/*` — no report/author info

New helper `get_optional_user` added to `backend/core/security.py` — returns `None` for unauthenticated requests instead of raising 401.

---

## Test Checklist

### Normal report (non-anonymous)
- [ ] Step 1: Upload a photo; AI category suggestion appears or falls back gracefully
- [ ] Step 2: Set category, subcategory, severity, description, affected people
- [ ] Step 3: Confirm GPS pin; check area name appears; set a landmark
- [ ] Step 4: "Show my name" is selected by default; summary card shows photo, category·subcategory, severity pill, area name, description preview; "Edit" links navigate to correct steps
- [ ] Submit: spinner + "Uploading photos…" shows during upload; on success → success screen with green check, "Report sent! धन्यवाद", "View my report" button navigates to `/reports/{id}`
- [ ] Confirm report appears in `/api/reports` list with real `reporter.name`
- [ ] Admin token: also sees real author name in `/api/reports/{id}`

### Anonymous report
- [ ] Step 4: Select "Anonymous citizen" radio card (green border, green fill radio dot)
- [ ] Submit same as above
- [ ] Non-owner, non-admin call to `GET /api/reports/{id}` → `reporter.name = "Anonymous citizen"`, `reporter.id = 0`, `reporter.phone = ""`
- [ ] Owner call to `GET /api/reports/{id}` → `reporter.name = "You (anonymous)"`, `reporter_id = owner id`
- [ ] Admin call → real name shown
- [ ] `GET /api/users/leaderboard` → anonymous reports excluded from impact score
- [ ] `GET /api/stats/home` `top_contributors` → anonymous reports excluded from scores

### Delete cleanup
- [ ] Delete a report with 2–3 photos: check Supabase Storage bucket — all photo URLs removed (including extra_photo_urls)
- [ ] Delete account with reports that have extra_photo_urls: all Storage photos cleaned up

### GPS accuracy warning (Part E)
- [ ] With GPS accuracy > 100 m: "Location may be approximate. Check the pin is in the right place." appears below the accuracy span in Step 3
- [ ] With GPS accuracy ≤ 100 m: warning does not appear

### Rate limiting
- [ ] Submitting more than 3 reports in a minute returns HTTP 429; Step 4 shows "You've submitted too many reports. Please wait a few minutes and try again."

---

## Build Result

```
vite v5.4.21 building for production...
✓ 3134 modules transformed.
✓ built in 27.99s
```

No TypeScript/import/syntax errors. Only a cosmetic `Browserslist` data-age warning (npm stderr) which does not affect the build.

Backend import check:
```
py -c "from routes.reports import router; from routes.users import router as u; from routes.stats import router as s; print('OK')"
# Output: OK
```

---

## Review Fixes Applied (round 1)

**B-1 — Heatmap KeyError on v2 reports** (`backend/routes/reports.py`):
- `intensity_map` now includes string keys `"minor": 0.3, "serious": 0.6, "dangerous": 1.0` alongside the existing `SeverityEnum` keys.
- Dict lookup changed to `.get(r.severity, 0.5)` so any unexpected value returns a safe fallback instead of `KeyError`.

**D-1 — "Try again" button label** (`frontend/src/pages/report-v2/Step4Review.jsx`):
- When `submitError` is non-null, the submit button now renders `t('tryAgain')` instead of `t('sendReport')`, matching the spec requirement.

Build after fixes: `✓ 3134 modules transformed, built in 28.09s` — no errors.

---

## Known Limitations / Open Questions

1. **`/api/users/profile` report list** — the owner's own anonymous reports show real author info in the profile `reports` list (Pydantic serialises directly). This is intentional per the plan: the profile endpoint is auth-required and the owner sees their own data. No masking applied there.

2. **`/api/users/leaderboard`** — the `privacy_leaderboard` flag is not yet wired; the leaderboard currently returns all users (the existing code doesn't filter on `privacy_leaderboard`). That is a pre-existing state, not introduced here.

3. **Severity column values** — the new `/v2` endpoint stores `"minor"/"serious"/"dangerous"` directly in the `severity` column (which is `String(20)`). Old reports use `"low"/"medium"/"high"`. Any frontend display that branches on severity value needs to handle both sets. The heatmap intensity map now handles all six values correctly.

4. **`area_name_ne` missing from FormData** — `Step4Review.jsx` appends `area_name_ne` from the wizard context if present (the context stores it from Step 3's reverse-geocode response). No issue.

5. **Photo `URL.createObjectURL` in success/discard flow** — thumbnail URLs created with `URL.createObjectURL` are revoked when `resetWizard()` runs (photos array cleared). On the success screen the wizard is already reset, so the thumbnail is gone — but the success screen doesn't show a thumbnail, only buttons. No issue.
