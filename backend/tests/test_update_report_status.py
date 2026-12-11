"""
Tests for the update_report_status admin endpoint.

Background: the original implementation called asyncio.get_event_loop() inside
a synchronous FastAPI route, then ran loop.run_until_complete(...). In Python
3.10+, asyncio.get_event_loop() raises a DeprecationWarning (and in some
configurations a RuntimeError) when no running loop exists in a synchronous
context. Even before that, loop.run_until_complete() raises RuntimeError when
called from inside an already-running event loop (which FastAPI + uvicorn uses),
causing the after-photo upload to fail silently while the status was still
changed — wrong behavior.

The fix: call upload_photo() directly (it is a plain synchronous function).
If the upload raises, return HTTP 500 and do NOT change the report status.

These tests use SQLite (DATABASE_URL=sqlite:///./test.db or the shared
test_sadaksathi.db used by conftest.py) and a mock/local upload path.
"""

import os
import io
import sys
from unittest.mock import patch, MagicMock

# Ensure the backend directory is on the path.
BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

# tests/conftest.py sets DATABASE_URL to SQLite before any import; we rely
# on that fixture being loaded first (it is, because conftest.py is session-scoped).
from tests.conftest import SEED, auth  # noqa: E402


# ── Helpers ────────────────────────────────────────────────────────────────────

def _png_1px() -> bytes:
    """Return a minimal valid JPEG for use as a fake photo upload."""
    from PIL import Image
    buf = io.BytesIO()
    img = Image.new("RGB", (10, 10), color=(200, 100, 50))
    img.save(buf, format="JPEG")
    return buf.getvalue()


# ── Tests ──────────────────────────────────────────────────────────────────────

class TestUpdateReportStatusNoPhoto:
    """Status update without an after-photo must succeed cleanly."""

    def test_start_work_sets_in_progress(self, client, admin_token):
        """PATCH status=in_progress on a pending report returns 200 and
        in_progress status."""
        rid = SEED["reports"]["r_minor"]["id"]
        # Reset to pending first so the test is repeatable.
        resp = client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "pending"},
        )
        assert resp.status_code == 200

        resp = client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "in_progress"},
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["status"] == "in_progress"

    def test_mark_fixed_sets_fixed_at(self, client, admin_token):
        """PATCH status=fixed sets fixed_at and returns 200."""
        rid = SEED["reports"]["r_minor"]["id"]
        resp = client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "fixed"},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["status"] == "fixed"
        assert body["fixed_at"] is not None


class TestUpdateReportStatusWithPhoto:
    """Status update with an after-photo must upload the photo and store the URL."""

    def test_photo_upload_succeeds_and_stores_url(self, client, admin_token):
        """When a valid JPEG is attached, upload_photo is called and
        after_photo_url is set on the returned report."""
        rid = SEED["reports"]["r_serious"]["id"]
        # Reset to in_progress so Mark Fixed is applicable.
        client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "in_progress"},
        )

        jpeg = _png_1px()
        resp = client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "fixed"},
            files={"after_photo": ("after.jpg", io.BytesIO(jpeg), "image/jpeg")},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["status"] == "fixed"
        # In local (no SUPABASE_URL) mode, upload_photo writes to UPLOAD_DIR
        # and returns a /uploads/<uuid>.jpg path.
        assert body["after_photo_url"] is not None
        assert body["after_photo_url"].startswith("/uploads/")

    def test_failed_upload_returns_500_and_does_not_change_status(
        self, client, admin_token
    ):
        """This test reproduces the original bug pattern: if upload_photo raises,
        the status must NOT be changed and the endpoint must return an error.

        Before the fix: the asyncio.get_event_loop() call either raised a
        RuntimeError (Python 3.10+ or running inside a loop) or the exception
        was swallowed by the bare except, leaving the status changed and no
        error returned to the caller.

        After the fix: upload failure raises HTTP 500 and the status is unchanged.
        """
        rid = SEED["reports"]["r_danger"]["id"]
        # Put the report into in_progress so we can try to mark it fixed.
        client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "in_progress"},
        )

        # Force upload_photo to raise so we can verify error handling.
        with patch("routes.admin.upload_photo", side_effect=RuntimeError("storage unavailable")):
            jpeg = _png_1px()
            resp = client.patch(
                f"/api/admin/reports/{rid}/status",
                headers=auth(admin_token),
                data={"status": "fixed"},
                files={"after_photo": ("after.jpg", io.BytesIO(jpeg), "image/jpeg")},
            )

        # Must return an error — not 200.
        assert resp.status_code == 500, (
            f"Expected 500 when upload fails, got {resp.status_code}: {resp.text}"
        )

        # Status must NOT have changed (still in_progress).
        check = client.get(
            f"/api/admin/reports/{rid}",
            headers=auth(admin_token),
        )
        assert check.status_code == 200
        assert check.json()["status"] == "in_progress", (
            "Status was changed even though the photo upload failed — "
            "this is the original bug."
        )


class TestUpdateReportStatusNotifications:
    """Notification messages must not contain 'Municipality' or 'road'."""

    def test_in_progress_notification_text(self, client, admin_token):
        """status=in_progress creates a notification with the new template."""
        from core.database import SessionLocal
        from models.notification import Notification

        rid = SEED["reports"]["r_blur"]["id"]
        client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "in_progress"},
        )

        db = SessionLocal()
        try:
            notif = (
                db.query(Notification)
                .filter(
                    Notification.report_id == rid,
                    Notification.type == "status_in_progress",
                )
                .order_by(Notification.id.desc())
                .first()
            )
            assert notif is not None, "No in_progress notification created"
            msg = notif.message
            assert "Municipality" not in msg, f"'Municipality' found in: {msg!r}"
            assert "road" not in msg.lower(), f"'road' found in: {msg!r}"
            assert "In progress" in msg, f"'In progress' missing from: {msg!r}"
        finally:
            db.close()

    def test_fixed_notification_text(self, client, admin_token):
        """status=fixed creates a notification with the new template."""
        from core.database import SessionLocal
        from models.notification import Notification

        rid = SEED["reports"]["r_normal"]["id"]
        client.patch(
            f"/api/admin/reports/{rid}/status",
            headers=auth(admin_token),
            data={"status": "fixed"},
        )

        db = SessionLocal()
        try:
            notif = (
                db.query(Notification)
                .filter(
                    Notification.report_id == rid,
                    Notification.type == "status_fixed",
                )
                .order_by(Notification.id.desc())
                .first()
            )
            assert notif is not None, "No fixed notification created"
            msg = notif.message
            assert "Municipality" not in msg, f"'Municipality' found in: {msg!r}"
            assert "road" not in msg.lower(), f"'road' found in: {msg!r}"
            assert "Fixed" in msg, f"'Fixed' missing from: {msg!r}"
        finally:
            db.close()


class TestAdminReportDetailEndpoint:
    """GET /api/admin/reports/{id} must return category, subcategory, area_name, is_anonymous."""

    def test_detail_includes_new_fields(self, client, admin_token):
        """The admin report detail endpoint returns the four required fields."""
        rid = SEED["reports"]["r_anon"]["id"]
        resp = client.get(
            f"/api/admin/reports/{rid}",
            headers=auth(admin_token),
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        # All four fields must be present in the response (may be null).
        assert "category"    in body, "Missing 'category' field"
        assert "subcategory" in body, "Missing 'subcategory' field"
        assert "area_name"   in body, "Missing 'area_name' field"
        assert "is_anonymous" in body, "Missing 'is_anonymous' field"
        # r_anon was created with is_anonymous=True — verify it round-trips.
        assert body["is_anonymous"] is True, (
            f"Expected is_anonymous=True for r_anon, got {body['is_anonymous']!r}"
        )

    def test_detail_requires_admin(self, client, other_token):
        """Non-admin users must receive 403."""
        rid = SEED["reports"]["r_normal"]["id"]
        resp = client.get(
            f"/api/admin/reports/{rid}",
            headers=auth(other_token),
        )
        assert resp.status_code == 403
