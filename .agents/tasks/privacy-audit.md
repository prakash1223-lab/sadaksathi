# Privacy Audit — SadakSathi Backend

Audited: `backend/routes/reports.py`

## (a) Anonymous report filtering

**Status: PARTIALLY IMPLEMENTED.**

The `_mask_reporter` helper in `reports.py` masks the `reporter_id` and `reporter.name` for anonymous reports when the viewer is not the owner or an admin. The name is replaced with `"Anonymous citizen"` and reporter_id becomes 0.

However, anonymous reports are **not filtered from the public list or detail endpoints**. Any caller (including unauthenticated visitors) can see all reports; anonymous ones appear with the masked reporter name. The report content (title, description, photo, location) is still publicly visible.

**What is working:** Reporter identity is masked for public viewers.
**What is NOT working:** Anonymous reports are still visible to the public in list/detail endpoints. The spec says "Anonymous reports are hidden from the public. Only moderators can see them."

This is a backend gap. The UI correctly maps `privacy_anonymous=true` to "Stay anonymous" and shows the warning helper text. The backend would need to add a filter like `q = q.filter(Report.is_anonymous == False)` for non-owner, non-admin queries.

## (b) display_name / show_name in public report responses

**Status: NOT IMPLEMENTED.**

The `reporter` field in public responses always returns `report.reporter.name` (the real `User.name`), regardless of `privacy_show_name`. The `_mask_reporter` helper only handles `is_anonymous`; it does not check `privacy_show_name` or use `display_name`.

**What is missing:** Public report responses should use `display_name` if set and `privacy_show_name` is true; they should use "Anonymous citizen" if `privacy_anonymous` is true; and owner/admin viewers should always see the real name.

## (c) Approximate location blur (privacy_blur_location)

**Status: NOT IMPLEMENTED.**

There is no code anywhere in `reports.py` or other public endpoints that applies a location offset for reports where `privacy_blur_location` is true. The `latitude` and `longitude` returned by `/reports` and `/reports/{id}` are always the exact stored coordinates, regardless of the reporter's privacy setting.

**What is missing:** When a report's reporter has `privacy_blur_location=true`, public list and detail responses (excluding the owner and admins) should return coordinates shifted by a deterministic per-report offset seeded by report id (never random per request), typically up to ~500 m. This is **not implemented** server-side.

**TODO for backend team:** Implement approximate location blur:
1. For each report in public list/detail endpoints, check if `report.reporter.privacy_blur_location` is true.
2. If true and viewer is not the owner or an admin, apply a deterministic offset seeded by `report.id` (e.g., using `hashlib` or a numeric seed so the offset is stable across requests).
3. Never apply the blur to the owner or admins.
4. The offset should shift coordinates by up to ~500 m (roughly ±0.004 degrees lat/lng).

---

## UI build decision

The toggle UI for all three privacy controls (name appearance, location, leaderboard) has been built as specified. Because (c) is not implemented server-side, a prominent TODO comment has been added to the JSX in the "Approximate location" radio option.
