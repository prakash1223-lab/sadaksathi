"""
Server-side photo processing for Tole Sathi.

process_photo(raw_bytes) → clean_bytes
----------------------------------------
Applies in one pass:

1. ImageOps.exif_transpose() — rotates pixels to match the EXIF orientation
   flag, so phone photos are never uploaded sideways.

2. Mode conversion — RGBA and palette images are converted to RGB so they
   save cleanly as JPEG.

3. Resize to max 1600px on the longest side (safety net; the browser should
   already have compressed, but we don't trust the client).

4. Re-save as JPEG quality 82, optimize=True, with NO extra EXIF/metadata
   (Pillow strips everything when you re-save without passing exif=).

The returned bytes are used for BOTH the Supabase upload and Gemini
classification — never the original bytes, so there's exactly one resize.

Raises:
    HTTPException 400 — if Pillow cannot open the file at all (corrupt /
                         not an image).
"""

import io
from PIL import Image, ImageOps
from fastapi import HTTPException

MAX_SIDE = 1280  # px — longest side cap (was 1600; reduced to target ~300-500 KB stored)
JPEG_QUALITY = 80  # was 82


def process_photo(raw_bytes: bytes) -> bytes:
    """
    Open, orient, convert, resize, and re-save as a clean JPEG.
    Returns the processed bytes.  Raises HTTP 400 for unreadable files.
    """
    try:
        img = Image.open(io.BytesIO(raw_bytes))
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file. Please upload a valid JPEG, PNG, or WEBP photo.",
        )

    # 1. Apply EXIF orientation so portrait photos aren't sideways
    try:
        img = ImageOps.exif_transpose(img)
    except Exception:
        pass  # non-fatal; some images have no EXIF at all

    # 2. Convert to plain RGB (strips alpha channel and palette modes)
    if img.mode not in ("RGB",):
        img = img.convert("RGB")

    # 3. Resize: cap the longest side at MAX_SIDE, preserve aspect ratio
    w, h = img.size
    longest = max(w, h)
    if longest > MAX_SIDE:
        scale = MAX_SIDE / longest
        img = img.resize(
            (int(w * scale), int(h * scale)),
            Image.LANCZOS,
        )

    # 4. Re-save as JPEG without any metadata.
    #    Not passing `exif=` means Pillow writes an empty EXIF block,
    #    which is equivalent to stripping GPS, device, and timestamp tags.
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    return buf.getvalue()


AVATAR_SIZE = 256       # px — both width and height
AVATAR_QUALITY = 85


def process_avatar(raw_bytes: bytes) -> bytes:
    """
    Open, orient, center-crop to square, resize to 256×256, and re-save as
    a clean JPEG with no metadata.  Raises HTTP 400 for unreadable files.

    Steps mirror process_photo (validate → exif_transpose → RGB → JPEG
    with no metadata) but add a center-crop before the resize, and always
    produce exactly 256×256 at quality 85.
    """
    try:
        img = Image.open(io.BytesIO(raw_bytes))
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file. Please upload a valid JPEG, PNG, or WEBP photo.",
        )

    # 1. Apply EXIF orientation
    try:
        img = ImageOps.exif_transpose(img)
    except Exception:
        pass  # non-fatal

    # 2. Convert to plain RGB
    if img.mode not in ("RGB",):
        img = img.convert("RGB")

    # 3. Center-crop to square (use the shorter side)
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top  = (h - side) // 2
    img = img.crop((left, top, left + side, top + side))

    # 4. Resize to AVATAR_SIZE × AVATAR_SIZE
    img = img.resize((AVATAR_SIZE, AVATAR_SIZE), Image.LANCZOS)

    # 5. Re-save as JPEG without any metadata
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=AVATAR_QUALITY, optimize=True)
    return buf.getvalue()
