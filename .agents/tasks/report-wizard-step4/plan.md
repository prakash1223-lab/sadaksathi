# Implementation Plan — Report Wizard Step 4 (Parts A–E)

---

## SQL for Supabase SQL Editor

Run this verbatim in the Supabase SQL Editor before deploying any backend changes:

```sql
ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS landmark VARCHAR(120) NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS extra_photo_urls TEXT NULL;   -- JSON array of strings
ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_category VARCHAR(50) NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_subcategory VARCHAR(50) NULL;
```

---

## Implementation Items

- [ ] 1. **Add the five new columns to the SQLAlchemy Report model and register startup migrations.**

  Add five columns to `Report` in `backend/models/report.py`:
  - `is_anonymous = Column(Boolean, nullable=False, default=False)` — import `Boolean` from sqlalchemy
  - `landmark = Column(String(120), nullable=True)`
  - `extra_photo_urls = Column(Text, nullable=True)` — stored as JSON string
  - `ai_category = Column(String(50), nullable=True)`
  - `ai_subcategory = Column(String(50), nullable=True)`

  Add the same five `ALTER TABLE … ADD COLUMN IF NOT EXISTS` statements to the `migrations` list in `backend/main.py`'s `startup()` function (mirror the SQL block above, identical syntax). This ensures Railway/Render picks them up automatically on the next deploy.

  Files: `backend/models/report.py`, `backend/main.py`

  Verify: `cd backend && python -c "from models.report import Report; print([c.name for c in Report.__table__.columns])"` — output must include `is_anonymous`, `landmark`, `extra_photo_urls`, `ai_category`, `ai_subcategory`.

---

- [ ] 2. **Add `POST /api/reports/v2` endpoint in `backend/routes/reports.py`.**

  Add `create_report_v2` immediately before the existing `delete_report` function in `reports.py`. Do NOT touch any existing function.

  **Route signature:**
  ```python
  @router.post("/v2", response_model=ReportV2Out, status_code=201)
  @user_limiter.limit("3/minute")
  @user_limiter.limit("15/day")
  async def create_report_v2(request: Request, ...):
  ```

  **New Pydantic output schema `ReportV2Out`** (add alongside existing `ReportOut`):
  - All fields from `ReportOut` plus: `is_anonymous: bool`, `landmark: Optional[str]`, `extra_photo_urls: Optional[str]`, `ai_category: Optional[str]`, `ai_subcategory: Optional[str]`

  **Form parameters** (all as `Form(...)` or `File(...)`):
  - `photo: UploadFile = File(...)` — required
  - `photo_2: Optional[UploadFile] = File(None)`
  - `photo_3: Optional[UploadFile] = File(None)`
  - `category: str = Form(...)`
  - `subcategory: str = Form(...)`
  - `severity: str = Form(...)` — "minor" / "serious" / "dangerous"
  - `description: Optional[str] = Form(None)`
  - `affected: Optional[str] = Form(None)` — JSON string e.g. `'["motorbikes","pedestrians"]'`
  - `lat: str = Form(...)`
  - `lng: str = Form(...)`
  - `accuracy: Optional[str] = Form(None)`
  - `area_name: Optional[str] = Form(None)`
  - `area_name_ne: Optional[str] = Form(None)`
  - `landmark: Optional[str] = Form(None)`
  - `is_anonymous: Optional[str] = Form("false")` — string "true"/"false"
  - `ai_category: Optional[str] = Form(None)`
  - `ai_subcategory: Optional[str] = Form(None)`

  **Validation (HTTP 400 on failure):**
  - `category` must be a key in `CATEGORIES` (from `core.categories`)
  - `subcategory` must be in `CATEGORIES[category]['subtypes']` list
  - `severity` must be one of `{"minor", "serious", "dangerous"}`
  - `affected` if provided: parse JSON; each key must be in `{"motorbikes","pedestrians","vehicles","cyclists","school_area","public_transport"}`
  - `lat`/`lng`: convert to float; raise 400 if conversion fails or values are out of plausible range (lat -90..90, lng -180..180)
  - `description`: if provided, len ≤ 500
  - `landmark`: if provided, len ≤ 120
  - Photos: collect `[photo, photo_2, photo_3]` filtering `None` entries; must be 1–3 photos; each must have content-type in `{"image/jpeg","image/png","image/webp"}` and be ≤ 5 MB

  **Photo processing and upload (atomic — all or nothing):**
  ```
  uploaded_urls = []
  for each raw photo bytes:
      clean = await run_in_threadpool(process_photo, raw)
      try:
          url = await run_in_threadpool(upload_photo, clean, "image/jpeg")
          uploaded_urls.append(url)
      except Exception:
          for already_uploaded in uploaded_urls:
              delete_photo(already_uploaded)
          raise HTTPException(502, "Photo upload failed. Please try again.")
  ```
  - `photo_url` = `uploaded_urls[0]`
  - `extra_photo_urls` = `json.dumps(uploaded_urls[1:])` if `len(uploaded_urls) > 1` else `None`

  **damage_type mapping** (preserves old map/filter/admin/export compat):
  ```python
  from core.categories import LEGACY_TYPE_MAP, CATEGORIES
  # Build reverse map: (category, subcategory) -> damage_type
  REVERSE_MAP = {v: k for k, v in LEGACY_TYPE_MAP.items()}
  damage_type = REVERSE_MAP.get((category, subcategory))
  # If not in LEGACY_TYPE_MAP (non-road categories), set damage_type = category
  if damage_type is None:
      damage_type = category
  ```

  **Reverse geocode fallback:** if `area_name` is `None` or empty, call `reverse_geocode(lat_f, lng_f)` in a threadpool and use the result.

  **Title generation:** `title = f"{CATEGORIES[category]['label']}: {subcategory.replace('_', ' ').title()}"` — the old `create_report` requires a title field; `create_report_v2` generates it internally.

  **Build the Report row** with all columns including the five new ones:
  - `is_anonymous = is_anonymous.lower() == "true"`
  - `landmark = landmark[:120] if landmark else None`
  - `extra_photo_urls = json.dumps(uploaded_urls[1:]) if len(uploaded_urls) > 1 else None`
  - `ai_category = ai_category`
  - `ai_subcategory = ai_subcategory`
  - `severity` stored as-is (new enum values "minor"/"serious"/"dangerous" — the `severity` column is `String(20)` without DB-enforced enum, so this is safe)
  - `category`, `subcategory`, `affected` as existing columns

  **Leaderboard note:** points/streaks/badges in this codebase are computed on-the-fly from the reports table (not stored). Anonymous reports still appear in the user's own report list (so their `impact_score` / streak compute normally in `profile` and `my-reports`). The public leaderboard exclusion is handled in Part C (item 3) by filtering in `get_leaderboard` and `home_stats`.

  **Notifications:** call `create_notification(db, current_user.id, report.id, "report_submitted", "Your report was submitted.")` and `db.commit()` after saving the report. (Same pattern as upvote milestone notification in existing code.)

  Files: `backend/routes/reports.py`

  Verify: `cd backend && python -c "from routes.reports import router; print([r.path for r in router.routes])"` — output must include `/v2`.

---

- [ ] 3. **Apply anonymous privacy masking across all public-facing endpoints.**

  **Helper function** — add near the top of each relevant file (or once in `core/security.py` and import it):
  ```python
  def _mask_reporter(report, current_user=None):
      """Return (reporter_id, reporter_name, reporter_phone) masked if anonymous and viewer is not admin/owner."""
      is_owner = current_user and current_user.id == report.reporter_id
      is_admin = current_user and current_user.is_admin
      if getattr(report, 'is_anonymous', False) and not is_admin:
          if is_owner:
              return report.reporter_id, "You (anonymous)", None
          return None, "Anonymous citizen", None
      return report.reporter_id, report.reporter.name, report.reporter.phone
  ```
  Because `is_anonymous` defaults to `False` on old reports (DB default), this is safe for all existing data.

  **Files to change and what changes:**

  **`backend/routes/reports.py`** — `list_reports` and `get_report`:
  - Both currently return `ReportOut` which includes `reporter: ReporterOut` with real name/phone/id.
  - Add optional auth dependency to both endpoints: `current_user: Optional[User] = Depends(get_optional_user)` where `get_optional_user` is a new helper in `core/security.py` that returns `None` for unauthenticated requests instead of raising (see `comments.py`'s guest pattern for reference — but write it properly using `try/except` on `get_current_user`).
  - After fetching the report, build a masked `ReportOut` manually: when `is_anonymous` is true and viewer is not admin, replace `reporter` with `ReporterOut(id=0, name="Anonymous citizen", phone="")` and set `reporter_id=0`.
  - For the report owner viewing their own anonymous report, replace `reporter` with `ReporterOut(id=report.reporter_id, name="You (anonymous)", phone="")`.
  - Admin callers (authenticated + `is_admin=True`) see the real data unchanged.

  **`backend/routes/users.py`** — `get_leaderboard` and `get_profile`:
  - `get_leaderboard`: add filter to exclude reports where `is_anonymous=True` from the per-user report count used for `impact_score` on the public leaderboard. Concretely, in `compute_stats` calls within `get_leaderboard`, filter: `db.query(Report).filter(Report.reporter_id == u.id, Report.is_anonymous == False).all()`. Do NOT change `get_profile` — the owner sees all their own reports including anonymous ones.
  - Also exclude users whose `privacy_leaderboard=False` (already done) — no change there.

  **`backend/routes/stats.py`** — `home_stats`:
  - In the `report_stats` subquery (for `top_contributors`), add `.filter(Report.is_anonymous == False)` to exclude anonymous reports from public scores.
  - In `_report_dict` calls for `recent`, `most_upvoted_open`, `recently_fixed`, `latest_report`: add `reporter_id` is not returned in those dicts currently — confirm by reading `_report_dict` (it does NOT return reporter info), so no masking is needed there.
  - For `top_contributors` list: the `name` field comes from `User.name`, not from a report — it is the contributor's real name. These users appear because they opted into the leaderboard (`privacy_leaderboard=True`). Their name is already public by their own preference; masking does not apply here (the user chose to be listed). No change needed in `top_contributors` names.

  **`backend/routes/comments.py`** — `list_comments` and `list_comments_authed`:
  - The `report` has an author; comments themselves are written by commenters (not the report author). The `CommentOut` only returns the commenter's `name` and `avatar_initials`, not the report author — no masking needed here.
  - However, if the frontend displays the report author alongside comments: the report detail endpoint (in `reports.py`) already handles masking after item 3's change, so no additional change here.

  **`backend/routes/notifications.py`** — `get_notifications`:
  - Notifications sent to report owners about their own anonymous reports are delivered to the owner, so the owner's real identity is fine.
  - Notifications sent to *other* users (e.g., nearby-report notifications): `NotificationOut` currently returns only `message: str` — it does NOT include the reporter's id/name, so no masking is needed.

  **`backend/routes/geo.py`** — no author info returned; no change needed.

  **`backend/routes/ai.py`** — no report/author info returned; no change needed.

  **`backend/routes/admin.py`** — admins see real author; no masking needed.

  **Summary of endpoints changed:**
  - `GET /api/reports` (list_reports) — reporter masked for anonymous reports
  - `GET /api/reports/{id}` (get_report) — reporter masked for anonymous reports
  - `GET /api/users/leaderboard` — anonymous reports excluded from impact score calculation
  - `GET /api/stats/home` — anonymous reports excluded from top_contributors impact score

  Files: `backend/routes/reports.py`, `backend/routes/users.py`, `backend/routes/stats.py`, `backend/core/security.py`

  Verify: Python import check — `cd backend && python -c "from routes.reports import router; from routes.users import router as u; from routes.stats import router as s; print('OK')"` must print `OK` with no errors.

---

- [ ] 4. **Add `submitReportV2(formData)` to the frontend API client.**

  Add at the bottom of `frontend/src/api/reports.js`:
  ```js
  // Report wizard (v2) step 4 — final submit (multipart, login required)
  export const submitReportV2 = (formData) =>
    api.post('/reports/v2', formData, { headers: { 'Content-Type': 'multipart/form-data' } })
  ```

  Files: `frontend/src/api/reports.js`

  Verify: `cd frontend && npm run build` — must succeed (import-only change, no runtime risk in build).

---

- [ ] 5. **Add i18n strings for Step 4 to `i18n.js`.**

  Add the following keys to the `STRINGS` object in `frontend/src/pages/report-v2/i18n.js`. These keys are referenced by Step4Review.jsx in item 6.

  ```js
  // Step 4 strings
  checkAndSend:        { en: 'Check and send', np: 'जाँच गरेर पठाउनुहोस्' },
  summaryTitle:        { en: 'Your report summary', np: 'तपाईंको रिपोर्ट सारांश' },
  edit:                { en: 'Edit', np: 'सम्पादन' },
  howNameAppear:       { en: 'How should your name appear?', np: 'तपाईंको नाम कसरी देखाउने?' },
  showMyName:          { en: 'Show my name', np: 'मेरो नाम देखाउनुहोस्' },
  showMyNameSub:       { en: 'Earns points and badges on your profile', np: 'तपाईंको प्रोफाइलमा पोइन्ट र ब्याज कमाउनुहोस्' },
  anonymousCitizen:    { en: 'Anonymous citizen', np: 'अज्ञात नागरिक' },
  anonymousCitizenSub: { en: 'Hidden from the public. Moderators can still see it\'s you.', np: 'सार्वजनिकबाट लुकाइएको। मध्यस्थकर्ताले अझै देख्न सक्छन्।' },
  emergencyBanner:     { en: 'Someone in danger right now? Call Police 100, Fire 101 or Ambulance 102 first. SadakSathi isn\'t an emergency service.', np: 'कोही अहिले खतरामा छ? पहिले प्रहरी १००, दमकल १०१ वा एम्बुलेन्स १०२ लाई फोन गर्नुहोस्। SadakSathi आपतकालीन सेवा होइन।' },
  submitDisclaimer:    { en: 'By sending, you confirm you saw this yourself. Reports are reviewed, and false reports are removed.', np: 'पठाएर तपाईं पुष्टि गर्नुहुन्छ कि यो तपाईंले आफैं देख्नुभयो। रिपोर्टहरू समीक्षा गरिन्छन् र झूटा रिपोर्टहरू हटाइन्छन्।' },
  sendReport:          { en: 'Send report', np: 'रिपोर्ट पठाउनुहोस्' },
  uploadingPhotos:     { en: 'Uploading photos…', np: 'फोटोहरू अपलोड हुँदैछन्…' },
  reportSent:          { en: 'Report sent! धन्यवाद', np: 'रिपोर्ट पठाइयो! धन्यवाद' },
  notifyWhenChanged:   { en: "We'll notify you when its status changes.", np: 'स्थिति परिवर्तन भएमा हामी तपाईंलाई सूचित गर्नेछौं।' },
  viewMyReport:        { en: 'View my report', np: 'मेरो रिपोर्ट हेर्नुहोस्' },
  backToHome:          { en: 'Back to home', np: 'गृहपृष्ठमा फर्कनुहोस्' },
  rateLimitMsg:        { en: 'You\'ve submitted too many reports. Please wait a few minutes and try again.', np: 'तपाईंले धेरै रिपोर्टहरू पठाउनुभयो। केही मिनेट प्रतीक्षा गरेर पुनः प्रयास गर्नुहोस्।' },
  submitError:         { en: 'Could not submit report. Please try again.', np: 'रिपोर्ट पठाउन सकिएन। पुनः प्रयास गर्नुहोस्।' },
  accuracyWarning:     { en: 'Location may be approximate. Check the pin is in the right place.', np: 'स्थान अनुमानित हुन सक्छ। पिन सही ठाउँमा छ कि जाँच्नुहोस्।' },
  ```

  Files: `frontend/src/pages/report-v2/i18n.js`

  Verify: `cd frontend && npm run build` — must succeed (string-only addition).

---

- [ ] 6. **Create `Step4Review.jsx` and wire it into the app.**

  Create `frontend/src/pages/report-v2/Step4Review.jsx` as a full replacement for `Step4Placeholder.jsx`. Do NOT delete the placeholder file — it stays in `index.js` as a named export for backward compat; just add the new export.

  **Imports needed:**
  - `useNavigate` from `react-router-dom`
  - `Send, CheckCircle, AlertTriangle, PenSquare` from `lucide-react`
  - `useReportWizard` from `../../contexts/ReportWizardContext`
  - `submitReportV2` from `../../api/reports`
  - `CATEGORIES, getSubtype` from `../../constants/categories`
  - `useLang, tr` from `./i18n`
  - `WizardHeader, WizardLayout` from their local files

  **Component state:**
  - `isAnonymous: boolean` — default `false`
  - `submitting: boolean` — default `false`
  - `submitError: string | null` — default `null`
  - `successData: { id: number } | null` — default `null`; when set, render success screen

  **Context values consumed** (destructured from `useReportWizard()`):
  `photos, aiResult, selectedCategory, selectedSubcategory, severity, description, affected, lat, lng, accuracy, area_name, landmark, resetWizard`

  **Severity display styles** (mirror Step2Details `SEVERITY_SELECTED_STYLES`):
  ```js
  const SEVERITY_PILL = {
    minor:     { backgroundColor: '#E5E7EB', color: '#374151' },
    serious:   { backgroundColor: '#FFF1CC', color: '#7A5200' },
    dangerous: { backgroundColor: '#FDE7E5', color: '#8A1C12' },
  }
  ```

  **Summary card layout:**
  - Left: `photos[0]` as a 72×72 `<img>` thumbnail with `object-cover rounded-xl`; overlay a `+N` badge in the bottom-right corner when `photos.length > 1` (N = `photos.length - 1`)
  - Right column:
    - Bold: `{catLabel} · {subLabel}` — look up labels via `CATEGORIES[selectedCategory]?.labelEn` and `getSubtype(selectedCategory, selectedSubcategory)?.labelEn`
    - Severity pill: `<span style={SEVERITY_PILL[severity]} className="text-xs font-semibold px-2.5 py-0.5 rounded-full">{tr('severity'+capitalize(severity), lang)}</span>` — reuse the severity label keys `severityMinor`/`severitySerious`/`severityDangerous` already in STRINGS
    - Area: `({area_name || '—'})`
    - Description preview: if `description`, show `"{description.slice(0, 80)}{description.length > 80 ? '…' : ''}"` in a muted italic span
    - Edit links row: three small green underlined buttons — "Edit photo" navigates to `/report/v2`, "Edit details" navigates to `/report/v2/details`, "Edit location" navigates to `/report/v2/location`

  **Anonymous radio cards:**
  Two `<button>` elements styled as cards with `border-2`, green border when selected:
  ```jsx
  {[
    { value: false, title: t('showMyName'),     sub: t('showMyNameSub') },
    { value: true,  title: t('anonymousCitizen'), sub: t('anonymousCitizenSub') },
  ].map(opt => (
    <button key={String(opt.value)} onClick={() => setIsAnonymous(opt.value)}
      className={`flex-1 text-left p-3 rounded-2xl border-2 transition-colors
        ${isAnonymous === opt.value ? 'border-sadak-green bg-sadak-green/10' : 'border-sadak-card bg-white'}`}
    >
      <div className="flex items-center gap-2 mb-0.5">
        <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0
          ${isAnonymous === opt.value ? 'border-sadak-green bg-sadak-green' : 'border-sadak-card'}`} />
        <span className="text-sm font-semibold text-sadak-text">{opt.title}</span>
      </div>
      <p className="text-xs text-sadak-muted pl-6">{opt.sub}</p>
    </button>
  ))}
  ```

  **Emergency banner:**
  ```jsx
  <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-2xl p-3">
    <AlertTriangle size={16} className="text-red-500 mt-0.5 shrink-0" />
    <p className="text-xs text-red-700 leading-relaxed">{t('emergencyBanner')}</p>
  </div>
  ```

  **Submit handler:**
  ```js
  const handleSubmit = async () => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      const fd = new FormData()
      fd.append('photo', photos[0])
      if (photos[1]) fd.append('photo_2', photos[1])
      if (photos[2]) fd.append('photo_3', photos[2])
      fd.append('category', selectedCategory)
      fd.append('subcategory', selectedSubcategory)
      fd.append('severity', severity)
      if (description) fd.append('description', description)
      if (affected?.length) fd.append('affected', JSON.stringify(affected))
      fd.append('lat', String(lat))
      fd.append('lng', String(lng))
      if (accuracy != null) fd.append('accuracy', String(accuracy))
      if (area_name) fd.append('area_name', area_name)
      if (landmark) fd.append('landmark', landmark)
      fd.append('is_anonymous', isAnonymous ? 'true' : 'false')
      if (aiResult?.category) fd.append('ai_category', aiResult.category)
      if (aiResult?.subcategory) fd.append('ai_subcategory', aiResult.subcategory)
      const res = await submitReportV2(fd)
      resetWizard()
      setSuccessData({ id: res.data.id })
    } catch (err) {
      if (err?.response?.status === 429) {
        setSubmitError(t('rateLimitMsg'))
      } else {
        setSubmitError(t('submitError'))
      }
    } finally {
      setSubmitting(false)
    }
  }
  ```

  **Footer:**
  ```jsx
  footer={
    <button onClick={handleSubmit} disabled={submitting}
      className="w-full min-h-[48px] rounded-2xl bg-sadak-dark-green text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-60">
      {submitting
        ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />{t('uploadingPhotos')}</>
        : <><Send size={18} />{t('sendReport')}</>}
    </button>
  }
  ```

  **Success screen** (renders when `successData !== null`, replaces WizardLayout content entirely):
  ```jsx
  if (successData) {
    return (
      <div className="min-h-screen bg-sadak-bg flex flex-col items-center justify-center px-6 gap-6">
        <CheckCircle size={80} className="text-sadak-green" />
        <h1 className="text-2xl font-bold text-sadak-text text-center">{t('reportSent')}</h1>
        <p className="text-sadak-muted text-center text-sm">{t('notifyWhenChanged')}</p>
        <div className="flex flex-col gap-3 w-full max-w-xs">
          <button onClick={() => navigate(`/reports/${successData.id}`)}
            className="w-full h-12 rounded-2xl bg-sadak-green text-white font-bold">
            {t('viewMyReport')}
          </button>
          <button onClick={() => navigate('/')}
            className="w-full h-12 rounded-2xl border border-sadak-card bg-white text-sadak-text font-semibold">
            {t('backToHome')}
          </button>
        </div>
      </div>
    )
  }
  ```

  **Update `index.js`:** add `export { default as Step4Review } from './Step4Review'`

  **Update `App.jsx`:** import `Step4Review` alongside the existing wizard imports, and change the `/report/v2/review` route element from `<Step4Placeholder />` to `<Step4Review />`.

  Files: `frontend/src/pages/report-v2/Step4Review.jsx` (new), `frontend/src/pages/report-v2/index.js`, `frontend/src/App.jsx`

  Verify: `cd frontend && npm run build` — must succeed with no errors.

---

- [ ] 7. **Add GPS accuracy warning to `Step3Location.jsx` (Part E).**

  In `Step3Location.jsx`, in the "Area name" section (lines ~175–185), after the accuracy display `<span>`, add:

  ```jsx
  {accuracy != null && accuracy > 100 && (
    <p className="text-xs text-amber-700 pl-6 mt-0.5">
      {t('accuracyWarning')}
    </p>
  )}
  ```

  The `accuracy` local state variable is already declared as `const [accuracy, setAccuracyState] = useState(null)` and updated in both the initial GPS callback and `handleRetryGPS`. The `accuracyWarning` key was added to STRINGS in item 5. The warning sits directly below the `{t('gpsAccuracy').replace('{n}', Math.round(accuracy))}` span, inside the same `flex flex-col gap-0.5` div.

  Files: `frontend/src/pages/report-v2/Step3Location.jsx`

  Verify: `cd frontend && npm run build` — must succeed.

---

- [ ] 8. **Add `extra_photo_urls` deletion to `delete_report` and `delete_account`.**

  **`delete_report`** in `backend/routes/reports.py`:
  - Before calling `db.delete(report)`, stash `extra_photo_urls_raw = report.extra_photo_urls`
  - After `db.commit()`, parse and delete:
    ```python
    import json as _json
    if extra_photo_urls_raw:
        try:
            for url in _json.loads(extra_photo_urls_raw):
                delete_photo(url)
        except Exception as e:
            print(f"[Storage] delete extra photos failed (non-fatal): {e}")
    ```

  **`delete_account`** in `backend/routes/users.py`:
  - In the loop `for r in reports:`, after `photo_urls.append(r.after_photo_url)`, add:
    ```python
    if r.extra_photo_urls:
        try:
            import json as _json
            photo_urls.extend(_json.loads(r.extra_photo_urls))
        except Exception:
            pass
    ```
  - The existing `for url in photo_urls: delete_photo(url)` loop already handles the rest.

  Files: `backend/routes/reports.py`, `backend/routes/users.py`

  Verify: `cd backend && python -c "from routes.reports import delete_report; from routes.users import delete_account; print('OK')"` — must print `OK`.

---

- [ ] 9. **Final build verification.**

  Run the frontend build and confirm it completes without errors.

  Files: (none — verification only)

  Verify:
  ```
  cd frontend && npm run build
  ```
  Expected: build completes, `dist/` updated, no TypeScript/import/syntax errors in output.

---

## Digest

### Files touched

| File | Block changed | Covered by |
|------|--------------|------------|
| `backend/models/report.py` | `Report` class — add 5 columns (lines ~30–43) | Item 1 |
| `backend/main.py` | `startup()` `migrations` list — add 5 ALTER statements (lines ~74–83) | Item 1 |
| `backend/routes/reports.py` | Add `ReportV2Out` schema; add `create_report_v2`; update `list_reports` and `get_report` with optional-auth masking; update `delete_report` with extra_photo_urls cleanup | Items 2, 3, 8 |
| `backend/routes/users.py` | `get_leaderboard` — filter `is_anonymous==False`; `delete_account` — extend photo_urls with extra_photo_urls | Items 3, 8 |
| `backend/routes/stats.py` | `home_stats` — add `is_anonymous==False` filter in `report_stats` subquery | Item 3 |
| `backend/core/security.py` | Add `get_optional_user` dependency | Item 3 |
| `frontend/src/api/reports.js` | Add `submitReportV2` export (append to end of file) | Item 4 |
| `frontend/src/pages/report-v2/i18n.js` | Add Step 4 + accuracyWarning strings to `STRINGS` object | Item 5 |
| `frontend/src/pages/report-v2/Step4Review.jsx` | New file | Item 6 |
| `frontend/src/pages/report-v2/index.js` | Add `Step4Review` export | Item 6 |
| `frontend/src/App.jsx` | Import `Step4Review`, change `/report/v2/review` route | Item 6 |
| `frontend/src/pages/report-v2/Step3Location.jsx` | Add accuracy warning paragraph after gpsAccuracy span (~line 183) | Item 7 |

### Build and test commands

- **Frontend build:** `cd frontend && npm run build` (Vite 5, no test suite — build success is the verification)
- **Backend import check:** `cd backend && python -c "from routes.reports import router; from routes.users import router; from routes.stats import router; print('OK')"`
- **Manual end-to-end checklist:**
  1. Submit a report as a logged-in user (non-anonymous) via the full v2 wizard; confirm it appears in report list with real author name.
  2. Submit a report as anonymous; confirm `/api/reports` list shows `reporter.name = "Anonymous citizen"` for a non-owner, non-admin caller; confirm the owner sees `"You (anonymous)"` in `/api/reports/{id}`.
  3. Confirm admin token sees real author on both reports.
  4. Delete the anonymous report; confirm Supabase Storage has removed all uploaded photos (check bucket in Supabase dashboard or logs).
  5. Delete account for a user with both anonymous and regular reports; confirm all photo URLs deleted.
  6. Set GPS accuracy to > 100 m in Step 3; confirm accuracy warning text appears below the area name.

### Key patterns observed in the codebase

- Rate limiting: stack two `@user_limiter.limit()` decorators for per-minute + per-day, exactly as in the existing `create_report`.
- Photo upload: synchronous `upload_photo` called via `run_in_threadpool`; `delete_photo` called after `db.commit()`, errors logged never raised.
- `CATEGORIES` in `core/categories.py` stores subtypes as plain strings (e.g. `"pothole"`); in `frontend/src/constants/categories.js` they are objects with `{ key, labelEn, labelNp }`. Validation on the backend iterates `CATEGORIES[category]['subtypes']` (which are strings), not objects.
- `SeverityEnum` has values `low/medium/high` (old model) but the new endpoint accepts `minor/serious/dangerous` as plain strings — `severity` column is `String(20)` without DB-enforced enum, so this is safe. Keep old enum values working for existing reports.
- `damage_type` backward compat: the `LEGACY_TYPE_MAP` in `core/categories.py` only covers road subtypes. For non-road categories, store `damage_type = category` (e.g. `"garbage"`) so admin filters and CSV exports still have a non-null value to group on.
- Anonymous exclusion from leaderboard: points are computed on-the-fly in `compute_stats(reports)` and `report_stats` subquery. Filtering `is_anonymous==False` in those two queries is the complete implementation — no stored "points" column to update.
