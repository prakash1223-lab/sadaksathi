"""
Photo storage — Supabase bucket in production, local filesystem in dev.

Upload flow:
  url = await upload_photo(file_bytes, content_type)

If SUPABASE_URL env var is set, bytes go to the "photos" bucket and
the public URL is returned. Otherwise the file is written to UPLOAD_DIR
and a relative /uploads/<name> path is returned so local dev still works.
"""

import os
import uuid

from core.config import settings

# ── Supabase client (lazy) ────────────────────────────────────────────────────

_client = None


def _sb():
    global _client
    if _client is None:
        from supabase import create_client
        _client = create_client(
            settings.SUPABASE_URL,
            settings.SUPABASE_SERVICE_KEY,
        )
    return _client


# ── Public API ────────────────────────────────────────────────────────────────

def upload_photo(file_bytes: bytes, content_type: str, folder: str = "reports") -> str:
    """
    Upload photo bytes and return a public URL string.

    Production (SUPABASE_URL set): uploads to Supabase Storage "photos" bucket
                                   under <folder>/<uuid>.jpg.
    Development (no SUPABASE_URL):  writes to local UPLOAD_DIR and returns a
                                    relative path like /uploads/<uuid>.jpg.

    folder: subfolder inside the "photos" bucket (default "reports").
            Pass folder="avatars" for profile photo uploads.
    """
    if settings.SUPABASE_URL:
        # ── Supabase path ──────────────────────────────────────────────────
        name = f"{folder}/{uuid.uuid4().hex}.jpg"
        _sb().storage.from_("photos").upload(
            name,
            file_bytes,
            {"content-type": content_type},
        )
        return _sb().storage.from_("photos").get_public_url(name)

    else:
        # ── Local fallback ─────────────────────────────────────────────────
        ext = "jpg" if "jpeg" in content_type or "jpg" in content_type else content_type.split("/")[-1]
        filename = f"{uuid.uuid4()}.{ext}"
        os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
        local_path = os.path.join(settings.UPLOAD_DIR, filename)
        with open(local_path, "wb") as f:
            f.write(file_bytes)
        return f"/uploads/{filename}"


def delete_photo(photo_url: str) -> None:
    """
    Delete a stored photo. Errors are logged but never re-raised.

    - Supabase URL  → removes the object from the "photos" bucket.
    - Local /uploads/ path → deletes the file from UPLOAD_DIR.
    - None / empty / data: URL → silently ignored.
    """
    if not photo_url or photo_url.startswith("data:"):
        return

    try:
        if settings.SUPABASE_URL and "/object/public/photos/" in photo_url:
            # Extract object path after "/object/public/photos/"
            marker = "/object/public/photos/"
            object_path = photo_url.split(marker, 1)[1]
            _sb().storage.from_("photos").remove([object_path])

        elif photo_url.startswith("/uploads/"):
            filename = os.path.basename(photo_url)
            local_path = os.path.join(settings.UPLOAD_DIR, filename)
            if os.path.exists(local_path):
                os.remove(local_path)

    except Exception as e:
        print(f"[Storage] delete_photo failed (non-fatal): {e}")
