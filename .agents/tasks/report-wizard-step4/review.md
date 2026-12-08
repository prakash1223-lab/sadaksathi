# Review: report-wizard-step4 (round 2 — commits 15bb817, 2cb8d36, ef53cca)

## Evidence gathered
- Commits reviewed: `15bb817` (feat), `2cb8d36` (fix), `ef53cca` (docs).
- Build evidence from commit messages: Vite 3134 modules, built in ~28s, no errors (feat commit); 3134 modules, built in 28.09s, no errors (fix commit). Backend import check OK.
- Prior blockers: B-1 (heatmap KeyError) and D-1 (Try Again button label) — both fixed in `2cb8d36`.

---

## Prior blockers — verification

### B-1 — Heatmap KeyError — RESOLVED
`backend/routes/reports.py` lines 233–241: `intensity_map` now includes all six severity strings (`SeverityEnum.low/medium/high` and `"low"/"medium"/"high"/"minor"/"serious"/"dangerous"`), and the lookup uses `.get(r.severity, 0.5)`. No KeyError is reachable.

### D-1 — Try Again button label — RESOLVED
`frontend/src/pages/report-v2/Step4Review.jsx` footer: when `submitError` is non-null, the ternary renders `t('tryAgain')` instead of `t('sendReport')`. Confirmed by `Select-String` output showing the ternary branch.

---

## Full checklist (all parts)

### Part A — Database columns
Five columns added in `models/report.py` and migrated via `main.py` startup (`ADD COLUMN IF NOT EXISTS`):
- `is_anonymous BOOLEAN NOT NULL DEFAULT false` ✓
- `landmark VARCHAR(120)` ✓
- `extra_photo_urls TEXT` ✓
- `ai_category VARCHAR(50)` ✓
- `ai_subcategory VARCHAR(50)` ✓

### Part B — POST /api/reports/v2
- Route registered as `@router.post("/v2")` at line 568; `report_id: int` on `/{report_id}` routes means FastAPI will not match "v2" as an integer, so there is no routing conflict. ✓
- Rate limits: `@user_limiter.limit("3/minute")` and `@user_limiter.limit("15/day")`. ✓
- All multipart fields declared. ✓
- Validation: category/subcategory against `CATEGORIES`, severity in `('minor','serious','dangerous')`, affected JSON parsed and checked against `AFFECTED_ALLOWED`, lat/lng range, description ≤ 500, landmark ≤ 120, 1–3 photos, jpeg/png/webp content-type, 5 MB each. ✓
- Atomic upload rollback: on `upload_photo` exception, all prior URLs deleted and 502 raised. `process_photo` HTTPException re-raised before any upload. ✓
- `extra_photo_urls = json.dumps(uploaded_urls[1:])` when len > 1, else None; `photo_url = uploaded_urls[0]`. ✓
- `damage_type` derived via `_REVERSE_LEGACY_MAP.get((category, subcategory))` falling back to `category`. ✓
- `is_anonymous` parsed from form string: `(is_anonymous or "false").lower() == "true"`. ✓
- Reverse-geocode fallback when `area_name` is empty. ✓
- Gemini not invoked. ✓
- Delete report deletes `extra_photo_urls` from storage. ✓
- Delete account collects `extra_photo_urls` for cleanup. ✓

### Part C — Anonymous privacy
- `GET /api/reports`: `get_optional_user` dep added; `_mask_reporter` applied per report. Non-owner non-admin sees `reporter_id=0, name="Anonymous citizen"`; owner sees `"You (anonymous)"`; admin sees real data. ✓
- `GET /api/reports/{id}`: same masking. ✓
- Leaderboard: `Report.is_anonymous == False` filter in `users.py`. ✓
- `stats.py` top_contributors subquery: `Report.is_anonymous == False` filter. ✓
- Owner `"You (anonymous)"` path in `_mask_reporter`. ✓
- Admin real author path in `_mask_reporter`. ✓
- Admin CSV export (`admin.py`) shows real reporter — intentional per spec ("Admins can still see the real author"). ✓
- `GET /api/reports/nearby` returns no reporter name/id fields — no masking needed. ✓
- Notifications, comments, heatmap — no reporter identity fields returned. ✓

### Part D — Step 4 frontend
- `Step4Review.jsx` exists, 276 lines, fully implemented. ✓
- `index.js` exports `Step4Review`. ✓
- Severity pill colors match `Step2Details.jsx`: minor=`#E5E7EB`/`#374151` (grey), serious=`#FFF1CC`/`#7A5200` (amber), dangerous=`#FDE7E5`/`#8A1C12` (red). ✓
- Anonymity radio cards with `isAnonymous=false` default (show name). ✓
- Submit button: `disabled={submitting}`, shows spinner + `t('uploadingPhotos')` during upload. ✓
- Error: message shown; button shows `t('tryAgain')` when `submitError` non-null. 429 sets `t('rateLimitMsg')`. ✓
- Success screen: `CheckCircle` icon, `t('reportSent')` = "Report sent! धन्यवाद", `t('notifyWhenChanged')`, "View my report" and "Back to home" buttons. ✓
- `submitReportV2` added to `api/reports.js`. ✓
- `App.jsx` routes `/report/v2/review` to `Step4Review` (Step4Placeholder replaced). ✓
- `WizardHeader step={4}` renders all four dots green. ✓
- Emergency banner (Police 100, Fire 101, Ambulance 102) present via `t('emergencyBanner')`. ✓
- Disclaimer text via `t('submitDisclaimer')`. ✓
- Summary card: photo thumbnail with +N badge, category·subcategory, severity pill, area_name, description preview, Edit links to steps 1/2/3. ✓

### Part E — Step 3 accuracy warning
- `Step3Location.jsx`: `accuracy != null && accuracy > 100` renders `t('accuracyWarning')` in amber text below the GPS accuracy span. ✓
- `accuracyWarning` i18n key: "Location may be approximate. Check the pin is in the right place." ✓

### Build
- Coder reported successful Vite build (3134 modules, no errors) in both feat and fix commit messages. ✓

---

## Blockers

None. Both prior blockers are verified fixed.
