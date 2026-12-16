"""
Tests for the avatar backend base (Task A).

Covers:
  - process_avatar: square output, EXIF stripped, garbage raises 400
  - upload_photo with folder="avatars": local fallback writes file, returns /uploads/ path
  - avatar_url_for: all privacy rules
  - delete_photo: Supabase path extraction (no extra "photos/" prefix)
"""

import io
import os
import struct
import sys

import pytest
from PIL import Image
from fastapi import HTTPException

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from core.photo import process_avatar  # noqa: E402
from core.storage import upload_photo, delete_photo  # noqa: E402
from core.privacy import avatar_url_for  # noqa: E402


# ── Helpers ───────────────────────────────────────────────────────────────────

def _make_png(width: int, height: int) -> bytes:
    """Create a plain RGB PNG of the given size (no EXIF)."""
    img = Image.new("RGB", (width, height), color=(100, 150, 200))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _gps_jpeg_bytes() -> bytes:
    """Build a JPEG that carries a GPS EXIF block."""
    img = Image.new("RGB", (120, 80), (200, 30, 30))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    jpeg = buf.getvalue()

    # Minimal little-endian TIFF with a GPSInfo IFD pointer
    ifd0 = struct.pack("<H", 1) + struct.pack("<HHI", 0x8825, 4, 1) + struct.pack("<I", 26)
    gps_ifd = (
        struct.pack("<H", 1)
        + struct.pack("<HHI", 2, 5, 3)
        + struct.pack("<I", 44)
        + struct.pack("<i", 0)
    )
    rationals = b"".join(struct.pack("<II", v, 1) for v in (27, 42, 0))
    tiff = b"II" + struct.pack("<HI", 42, 8) + ifd0 + gps_ifd + rationals
    app1 = b"\xff\xe1" + struct.pack(">H", 2 + 6 + len(tiff)) + b"Exif\x00\x00" + tiff
    return jpeg[:2] + app1 + jpeg[2:]


def _user(avatar_url=None, show_name=True, anonymous=False, is_admin=False):
    """Return a minimal user-like namespace for unit tests (no DB, no SA)."""
    class _U:
        pass
    u = _U()
    u.id = 1
    u.name = "Test User"
    u.display_name = None
    u.phone = "9800000000"
    u.hashed_password = "x"
    u.is_admin = is_admin
    u.avatar_url = avatar_url
    u.privacy_show_name = show_name
    u.privacy_anonymous = anonymous
    return u


# ── process_avatar ────────────────────────────────────────────────────────────

class TestProcessAvatar:
    def test_non_square_png_gives_256x256_jpeg(self):
        """A 300×200 PNG must come out as a 256×256 JPEG."""
        raw = _make_png(300, 200)
        result = process_avatar(raw)
        out = Image.open(io.BytesIO(result))
        assert out.format == "JPEG"
        assert out.size == (256, 256)

    def test_portrait_png_gives_256x256_jpeg(self):
        """A tall 100×400 PNG must also come out as 256×256."""
        raw = _make_png(100, 400)
        result = process_avatar(raw)
        out = Image.open(io.BytesIO(result))
        assert out.size == (256, 256)

    def test_square_png_gives_256x256_jpeg(self):
        """A 512×512 PNG must come out as 256×256."""
        raw = _make_png(512, 512)
        result = process_avatar(raw)
        out = Image.open(io.BytesIO(result))
        assert out.size == (256, 256)

    def test_exif_stripped(self):
        """GPS EXIF must not appear in the output."""
        raw = _gps_jpeg_bytes()
        # Confirm the input carries GPS
        src = Image.open(io.BytesIO(raw))
        assert 34853 in (src._getexif() or {}), "test fixture must carry GPSInfo"

        result = process_avatar(raw)
        out = Image.open(io.BytesIO(result))
        exif = out._getexif()
        assert not exif or 34853 not in exif, "GPS tag must be stripped"
        assert b"Exif" not in result[:200]

    def test_garbage_raises_400(self):
        """Garbage bytes must raise HTTPException with status 400."""
        with pytest.raises(HTTPException) as exc_info:
            process_avatar(b"not an image at all \x00\x01\x02")
        assert exc_info.value.status_code == 400


# ── upload_photo with folder="avatars" ───────────────────────────────────────

class TestUploadPhotoAvatarFolder:
    def test_local_fallback_writes_file_and_returns_uploads_path(self, tmp_path, monkeypatch):
        """With SUPABASE_URL empty, upload_photo(folder='avatars') writes locally."""
        import core.storage as storage_mod
        from core.config import settings as cfg

        monkeypatch.setattr(cfg, "SUPABASE_URL", "")
        monkeypatch.setattr(cfg, "UPLOAD_DIR", str(tmp_path))

        raw = _make_png(64, 64)
        url = upload_photo(raw, "image/jpeg", folder="avatars")

        assert url.startswith("/uploads/")
        # The file must exist on disk
        filename = url.split("/uploads/")[1]
        assert (tmp_path / filename).exists()

    def test_default_folder_is_reports(self, tmp_path, monkeypatch):
        """Calling upload_photo without folder= must still work (default='reports')."""
        from core.config import settings as cfg

        monkeypatch.setattr(cfg, "SUPABASE_URL", "")
        monkeypatch.setattr(cfg, "UPLOAD_DIR", str(tmp_path))

        raw = _make_png(64, 64)
        url = upload_photo(raw, "image/jpeg")
        assert url.startswith("/uploads/")


# ── avatar_url_for ────────────────────────────────────────────────────────────

class TestAvatarUrlFor:
    def test_none_user_returns_none(self):
        assert avatar_url_for(None, None) is None

    def test_empty_avatar_returns_none(self):
        u = _user(avatar_url=None)
        assert avatar_url_for(u, None) is None

    def test_blank_avatar_string_returns_none(self):
        u = _user(avatar_url="")
        assert avatar_url_for(u, None) is None

    def test_public_user_with_avatar_returns_url(self):
        """Normal user, show_name=True, not anonymous — public viewer gets the URL."""
        u = _user(avatar_url="https://example.com/avatar.jpg", show_name=True, anonymous=False)
        u.id = 42
        viewer = _user()
        viewer.id = 99
        assert avatar_url_for(u, viewer) == "https://example.com/avatar.jpg"

    def test_owner_always_sees_avatar(self):
        """Viewer == user.id → always returns avatar, even if name is hidden."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=False)
        u.id = 7
        viewer = _user()
        viewer.id = 7
        viewer.is_admin = False
        assert avatar_url_for(u, viewer) == "https://example.com/a.jpg"

    def test_admin_always_sees_avatar(self):
        """Admin viewer → always returns avatar."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=False, anonymous=True)
        u.id = 5
        admin = _user(is_admin=True)
        admin.id = 99
        assert avatar_url_for(u, admin) == "https://example.com/a.jpg"

    def test_hidden_name_hides_avatar(self):
        """privacy_show_name=False → non-privileged viewer gets None."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=False)
        u.id = 5
        viewer = _user()
        viewer.id = 99
        viewer.is_admin = False
        assert avatar_url_for(u, viewer) is None

    def test_anonymous_user_hides_avatar(self):
        """privacy_anonymous=True → non-privileged viewer gets None."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=True, anonymous=True)
        u.id = 5
        viewer = _user()
        viewer.id = 99
        viewer.is_admin = False
        assert avatar_url_for(u, viewer) is None

    def test_null_show_name_treated_as_true(self):
        """privacy_show_name=None (NULL) → treated as True → avatar shown."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=None)
        u.id = 5
        viewer = _user()
        viewer.id = 99
        viewer.is_admin = False
        assert avatar_url_for(u, viewer) == "https://example.com/a.jpg"

    def test_null_anonymous_treated_as_false(self):
        """privacy_anonymous=None (NULL) → treated as False → avatar not hidden by this rule."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=True, anonymous=None)
        u.id = 5
        viewer = _user()
        viewer.id = 99
        viewer.is_admin = False
        assert avatar_url_for(u, viewer) == "https://example.com/a.jpg"

    def test_unauthenticated_viewer_respects_privacy(self):
        """viewer=None with public user → returns URL."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=True, anonymous=False)
        u.id = 5
        assert avatar_url_for(u, None) == "https://example.com/a.jpg"

    def test_unauthenticated_viewer_hidden_name(self):
        """viewer=None with show_name=False → None."""
        u = _user(avatar_url="https://example.com/a.jpg", show_name=False)
        u.id = 5
        assert avatar_url_for(u, None) is None


# ── delete_photo Supabase path extraction ────────────────────────────────────

class TestDeletePhotoSupabasePath:
    def test_avatars_path_calls_remove_without_photos_prefix(self, monkeypatch):
        """URL ending in .../object/public/photos/avatars/x.jpg must call
        remove(["avatars/x.jpg"]) — no extra "photos/" prefix."""
        from core.config import settings as cfg
        import core.storage as storage_mod

        monkeypatch.setattr(cfg, "SUPABASE_URL", "https://fake.supabase.co")

        captured = {}

        class _FakeBucket:
            def remove(self, paths):
                captured["paths"] = paths

        class _FakeStorage:
            def from_(self, bucket):
                assert bucket == "photos"
                return _FakeBucket()

        class _FakeClient:
            storage = _FakeStorage()

        # Inject our fake client
        storage_mod._client = _FakeClient()

        url = "https://fake.supabase.co/storage/v1/object/public/photos/avatars/x.jpg"
        delete_photo(url)

        assert captured.get("paths") == ["avatars/x.jpg"], (
            f"Expected ['avatars/x.jpg'], got {captured.get('paths')!r}"
        )

    def test_reports_path_calls_remove_without_photos_prefix(self, monkeypatch):
        """URL ending in .../object/public/photos/reports/abc.jpg must call
        remove(["reports/abc.jpg"])."""
        from core.config import settings as cfg
        import core.storage as storage_mod

        monkeypatch.setattr(cfg, "SUPABASE_URL", "https://fake.supabase.co")

        captured = {}

        class _FakeBucket:
            def remove(self, paths):
                captured["paths"] = paths

        class _FakeStorage:
            def from_(self, bucket):
                return _FakeBucket()

        class _FakeClient:
            storage = _FakeStorage()

        storage_mod._client = _FakeClient()

        url = "https://fake.supabase.co/storage/v1/object/public/photos/reports/abc.jpg"
        delete_photo(url)

        assert captured.get("paths") == ["reports/abc.jpg"]
