# Privacy enforcement on every public endpoint (pass 2)

This pass adds the six fixes the previous review requested: Python-side bbox filtering on blurred coordinates, commenter name privilege corrected to commenter-self-or-admin only, the leaderboard and TopContributors React keys, test upload artifact ignore, and positive-radius validation on nearby. All six are confirmed implemented. 15 tests pass against the recorded run.

**Watch for:** no blocking concerns remain. One minor observation — `upvote_report` triggers a lazy-load of the reporter relationship instead of using `joinedload` — is not a privacy issue (the session is open, the data is correct) but is inconsistent with every other report-fetching path in the file. No schema change was applied; nothing is committed; the branch is `dev`.

**Verdict**: APPROVED

## High-level view

The bbox oracle is closed: the SQL query fetches a padded superset (bounds widened by `BLUR_PAD_DEGREES = 0.005°`) and Python re-filters on `coords_for(report, current_user)`. A tight box around a report's true stored position returns nothing; a box around the displayed blurred position returns the report. `test_bbox_does_not_reveal_exact_position` confirms both directions.

Commenter-name privilege now belongs to the commenter, not the report owner. `list_comments`, `list_comments_authed`, and `list_reviews` all call `author_label(c.user, current_user)` directly; real names reach only `viewer.id == user.id` (the commenter themselves) or an admin.

The leaderboard and TopContributors React keys are one-liners: `key={entry.rank}` and `key={idx}`. The `.gitignore` entry for `backend/tests/uploads/` and `gt=0` on the nearby radius complete the housekeeping.

<details>
<summary>Issues (0)</summary>

No blocking issues remain.

</details>

<details>
<summary>Details</summary>

### Upvote endpoint missing joinedload (minor, non-blocking)

`upvote_report` queries `Report` without `options(joinedload(Report.reporter))`, then calls `serialize_report(report, current_user)`. `serialize_report` accesses `report.reporter` to check `privacy_blur_location` and build the `reporter` dict. Because the SQLAlchemy session is still open for the request and the relationship has no `lazy="raise"`, this triggers one extra SELECT rather than failing silently. The result is correct; it is worth adding `joinedload` there for consistency with every other report-fetching path in the file, but it does not block this change.

### Test coverage

All five rules are covered across 15 tests. The admin CSV export (`GET /admin/export`) is not tested here and is outside the privacy rules' scope (it is admin-only), but it does include exact coordinates and reporter phone — by design for admin views, unchanged by this diff.

</details>

<details>
<summary>File map</summary>

- `.gitignore` — adds `backend/tests/uploads/`
- `backend/core/security.py` — `_user_from_payload` coerces JWT `sub` to `int`; shared between `get_current_user` and `get_optional_user`
- `backend/core/privacy.py` *(new)* — single owner of all five privacy rules: `is_privileged`, `blur_offset_m`, `blurred_coords`, `coords_for`, `author_label`, `serialize_report`, `exclude_anonymous`
- `backend/main.py` — `/api/stats` root endpoint excludes anonymous reports from `total`, `fixed`, `pending` counts
- `backend/routes/reports.py` — `list_reports` bbox uses Python-side blurred-coord filter; `get_heatmap`, `get_nearby_reports`, `get_report`, `upvote_report`, `update_report` all go through `serialize_report`; `_mask_reporter` removed
- `backend/routes/stats.py` — anonymous filter on every query; `_report_dict` uses `coords_for`; `top_contributors` drops user id, uses name rule, filters `privacy_show_name=True`
- `backend/routes/users.py` — leaderboard filters `privacy_leaderboard=True` and `privacy_show_name=True`; `user_id` hardcoded to 0
- `backend/routes/comments.py` — `list_comments` uses `get_optional_user`; `list_reviews` gains `current_user` parameter; all author names through `author_label`; anonymous-report gate on all comment/review endpoints
- `backend/tests/conftest.py` *(new)* — session-scoped TestClient, six seeded users, eight seeded reports, comments and reviews
- `backend/tests/test_privacy.py` *(new)* — 15 tests covering all five rules per endpoint
- `backend/requirements-dev.txt` *(new)* — `pytest==9.2.0`, `httpx==0.28.1`
- `frontend/src/components/home/TopContributors.jsx` — `key={c.id}` → `key={idx}`
- `frontend/src/pages/Leaderboard.jsx` — `key={entry.user_id}` → `key={entry.rank}`

Full diff: `git -C <repo> diff`

</details>
