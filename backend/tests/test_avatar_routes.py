"""
Tests for POST /users/avatar and DELETE /users/avatar (Task B).

Covers:
  - upload a valid PNG: 200, avatar_url saved, file result is a 256×256 JPEG
  - upload a second photo: old url replaced, delete_photo called with old url
  - wrong type (text/plain): 400
  - file over 5 MB: 400
  - garbage bytes with image/png type: 400
  - no login: 401
  - DELETE removes avatar and calls delete_photo
  - DELETE with no avatar is fine (200, avatar_url=None)
  - rate limit: 6th upload in an hour gets 429
  - account deletion with avatar calls delete_photo for it
  - GET /users/profile returns avatar_url for the owner
"""

import io
import os
import sys
from unittest.mock import patch, MagicMock

import pytest
from PIL import Image

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from tests.conftest import SEED, auth  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from core.security import hash_password, create_access_token  # noqa: E402
from models.user import User  # noqa: E402


# ── Helpers ───────────────────────────────────────────────────────────────────

def _png_bytes(width: int = 100, height: int = 100) -> bytes:
    img = Image.new("RGB", (width, height), color=(80, 120, 200))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _create_user(name: str, phone: str) -> int:
    db = SessionLocal()
    try:
        u = User(
            name=name,
            phone=phone,
            email=f"{phone}@avatar.test",
            hashed_password=hash_password("secret123"),
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _get_avatar_url(user_id: int):
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == user_id).first()
        return u.avatar_url if u else None
    finally:
        db.close()


def _set_avatar_url(user_id: int, url: str):
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == user_id).first()
        if u:
            u.avatar_url = url
            db.commit()
    finally:
        db.close()


def _reset_limiter():
    """Reset slowapi in-memory storage so rate-limit tests start fresh."""
    from core.limiter import user_limiter
    user_limiter._storage.reset()


# ── Upload tests ──────────────────────────────────────────────────────────────

class TestUploadAvatar:
    def test_valid_png_returns_200_and_saves_url(self, client):
        """POST with a valid PNG returns 200 and avatar_url is saved."""
        _reset_limiter()
        uid = _create_user("AvatarTest1", "9877700001")
        token = create_access_token({"sub": str(uid)})

        resp = client.post(
            "/api/users/avatar",
            files={"file": ("photo.png", _png_bytes(), "image/png")},
            headers=auth(token),
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert "avatar_url" in data
        assert data["avatar_url"] is not None
        # Confirm it was persisted
        assert _get_avatar_url(uid) == data["avatar_url"]

    def test_valid_png_result_is_256x256_jpeg(self, client, tmp_path, monkeypatch):
        """The stored file must be a 256×256 JPEG."""
        _reset_limiter()
        from core.config import settings as cfg
        monkeypatch.setattr(cfg, "SUPABASE_URL", "")
        monkeypatch.setattr(cfg, "UPLOAD_DIR", str(tmp_path))

        uid = _create_user("AvatarTest2", "9877700002")
        token = create_access_token({"sub": str(uid)})

        resp = client.post(
            "/api/users/avatar",
            files={"file": ("photo.png", _png_bytes(300, 200), "image/png")},
            headers=auth(token),
        )
        assert resp.status_code == 200, resp.text
        avatar_url = resp.json()["avatar_url"]
        # avatar_url is like /uploads/<uuid>.jpg
        filename = avatar_url.split("/uploads/")[1]
        file_path = tmp_path / filename
        assert file_path.exists(), f"File not found: {file_path}"

        img = Image.open(str(file_path))
        assert img.format == "JPEG"
        assert img.size == (256, 256)

    def test_second_upload_replaces_url_and_deletes_old(self, client, tmp_path, monkeypatch):
        """Uploading a second photo calls delete_photo with the old URL."""
        _reset_limiter()
        from core.config import settings as cfg
        monkeypatch.setattr(cfg, "SUPABASE_URL", "")
        monkeypatch.setattr(cfg, "UPLOAD_DIR", str(tmp_path))

        uid = _create_user("AvatarTest3", "9877700003")
        token = create_access_token({"sub": str(uid)})

        # First upload
        resp1 = client.post(
            "/api/users/avatar",
            files={"file": ("a.png", _png_bytes(), "image/png")},
            headers=auth(token),
        )
        assert resp1.status_code == 200
        old_url = resp1.json()["avatar_url"]

        # Second upload — mock delete_photo so we can observe the call
        deleted = []
        with patch("routes.users.delete_photo", side_effect=lambda u: deleted.append(u)):
            resp2 = client.post(
                "/api/users/avatar",
                files={"file": ("b.png", _png_bytes(), "image/png")},
                headers=auth(token),
            )
        assert resp2.status_code == 200
        new_url = resp2.json()["avatar_url"]

        assert new_url != old_url
        assert old_url in deleted, f"delete_photo not called with old URL. Calls: {deleted}"
        assert _get_avatar_url(uid) == new_url

    def test_wrong_content_type_returns_400(self, client):
        """Uploading a text/plain file returns 400."""
        _reset_limiter()
        uid = _create_user("AvatarTest4", "9877700004")
        token = create_access_token({"sub": str(uid)})

        resp = client.post(
            "/api/users/avatar",
            files={"file": ("notes.txt", b"hello world", "text/plain")},
            headers=auth(token),
        )
        assert resp.status_code == 400
        assert "JPG" in resp.json()["detail"] or "PNG" in resp.json()["detail"]

    def test_file_over_5mb_returns_400(self, client):
        """File over 5 MB returns 400."""
        _reset_limiter()
        uid = _create_user("AvatarTest5", "9877700005")
        token = create_access_token({"sub": str(uid)})

        big = b"x" * (5 * 1024 * 1024 + 1)
        resp = client.post(
            "/api/users/avatar",
            files={"file": ("big.png", big, "image/png")},
            headers=auth(token),
        )
        assert resp.status_code == 400
        assert "5 MB" in resp.json()["detail"] or "large" in resp.json()["detail"].lower()

    def test_garbage_bytes_with_png_type_returns_400(self, client):
        """Garbage bytes declared as image/png must return 400."""
        _reset_limiter()
        uid = _create_user("AvatarTest6", "9877700006")
        token = create_access_token({"sub": str(uid)})

        resp = client.post(
            "/api/users/avatar",
            files={"file": ("bad.png", b"\x00\x01\x02garbage", "image/png")},
            headers=auth(token),
        )
        assert resp.status_code == 400

    def test_no_login_returns_401(self, client):
        """POST without auth returns 401."""
        resp = client.post(
            "/api/users/avatar",
            files={"file": ("photo.png", _png_bytes(), "image/png")},
        )
        assert resp.status_code == 401


# ── Delete avatar tests ───────────────────────────────────────────────────────

class TestDeleteAvatar:
    def test_delete_removes_avatar_and_calls_delete_photo(self, client, tmp_path, monkeypatch):
        """DELETE /users/avatar clears avatar_url and calls delete_photo."""
        _reset_limiter()
        from core.config import settings as cfg
        monkeypatch.setattr(cfg, "SUPABASE_URL", "")
        monkeypatch.setattr(cfg, "UPLOAD_DIR", str(tmp_path))

        uid = _create_user("AvatarDel1", "9877700011")
        token = create_access_token({"sub": str(uid)})

        # Upload first
        resp = client.post(
            "/api/users/avatar",
            files={"file": ("photo.png", _png_bytes(), "image/png")},
            headers=auth(token),
        )
        assert resp.status_code == 200
        old_url = resp.json()["avatar_url"]

        # Now delete
        deleted = []
        with patch("routes.users.delete_photo", side_effect=lambda u: deleted.append(u)):
            resp2 = client.delete("/api/users/avatar", headers=auth(token))
        assert resp2.status_code == 200
        assert resp2.json() == {"avatar_url": None}
        assert _get_avatar_url(uid) is None
        assert old_url in deleted, f"delete_photo not called with old url. Got: {deleted}"

    def test_delete_with_no_avatar_is_ok(self, client):
        """DELETE when user has no avatar returns 200 with avatar_url=None (no error)."""
        uid = _create_user("AvatarDel2", "9877700012")
        token = create_access_token({"sub": str(uid)})

        resp = client.delete("/api/users/avatar", headers=auth(token))
        assert resp.status_code == 200
        assert resp.json() == {"avatar_url": None}

    def test_no_login_delete_returns_401(self, client):
        """DELETE without auth returns 401."""
        resp = client.delete("/api/users/avatar")
        assert resp.status_code == 401


# ── Rate limit test ───────────────────────────────────────────────────────────

class TestAvatarRateLimit:
    def test_sixth_upload_returns_429(self, client):
        """The 6th upload within an hour returns 429."""
        _reset_limiter()
        uid = _create_user("AvatarRate1", "9877700021")
        token = create_access_token({"sub": str(uid)})
        headers = auth(token)

        # 5 valid uploads should succeed (or fail for image reasons — we only care about 429)
        # We use garbage bytes here so process_avatar raises 400, not a real storage write,
        # but the rate limiter is checked BEFORE the handler body runs.
        # Actually slowapi checks the limit inside the handler (decorator on the function),
        # so we need to get past the content-type check. Use valid PNG bytes.
        for i in range(5):
            _reset_limiter() if i == 0 else None
            resp = client.post(
                "/api/users/avatar",
                files={"file": ("photo.png", _png_bytes(), "image/png")},
                headers=headers,
            )
            # Each of the first 5 may succeed (200) or fail on storage (500) in test env,
            # but must NOT be 429.
            assert resp.status_code != 429, f"Got 429 on attempt {i+1} (expected it only on 6)"

        # 6th upload must be rate limited
        resp6 = client.post(
            "/api/users/avatar",
            files={"file": ("photo.png", _png_bytes(), "image/png")},
            headers=headers,
        )
        assert resp6.status_code == 429, (
            f"Expected 429 on 6th upload, got {resp6.status_code}: {resp6.text}"
        )


# ── Account deletion with avatar ─────────────────────────────────────────────

class TestAccountDeletionWithAvatar:
    def test_delete_account_calls_delete_photo_for_avatar(self, client):
        """Deleting an account that has an avatar also calls delete_photo for it."""
        uid = _create_user("AvatarAccDel", "9877700031")
        # Give the user a fake avatar URL
        _set_avatar_url(uid, "/uploads/fake_avatar.jpg")

        token = create_access_token({"sub": str(uid)})

        deleted = []
        with patch("routes.users.delete_photo", side_effect=lambda u: deleted.append(u)):
            resp = client.request(
                "DELETE",
                "/api/users/account",
                json={"password": "secret123"},
                headers=auth(token),
            )
        assert resp.status_code == 200
        assert "/uploads/fake_avatar.jpg" in deleted, (
            f"Expected avatar url in delete_photo calls. Got: {deleted}"
        )


# ── UserOut avatar_url in GET /users/profile ─────────────────────────────────

class TestProfileAvatarUrl:
    def test_profile_includes_avatar_url_for_owner(self, client):
        """GET /users/profile returns avatar_url in the user object."""
        uid = _create_user("AvatarProfile1", "9877700041")
        _set_avatar_url(uid, "https://example.com/my_avatar.jpg")
        token = create_access_token({"sub": str(uid)})

        resp = client.get("/api/users/profile", headers=auth(token))
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert "avatar_url" in data["user"], "avatar_url missing from user object"
        assert data["user"]["avatar_url"] == "https://example.com/my_avatar.jpg"

    def test_profile_avatar_url_is_none_when_not_set(self, client):
        """GET /users/profile returns avatar_url=None when not set."""
        uid = _create_user("AvatarProfile2", "9877700042")
        token = create_access_token({"sub": str(uid)})

        resp = client.get("/api/users/profile", headers=auth(token))
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert "avatar_url" in data["user"]
        assert data["user"]["avatar_url"] is None
