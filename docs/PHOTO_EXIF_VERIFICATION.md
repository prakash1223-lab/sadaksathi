# Verifying EXIF Metadata Removal

This guide shows how to confirm that photos uploaded to SadakSathi have their EXIF metadata (GPS, device info, timestamps) stripped by the server.

---

## Tools Required

### Option 1: exiftool (Command-line)

**Install:**
```bash
# Ubuntu/Debian
sudo apt install exiftool

# macOS (Homebrew)
brew install exiftool

# Windows (Chocolatey)
choco install exiftool

# Or download from: https://exiftool.org/
```

**Usage:**
```bash
# Download a photo from your Supabase bucket (or local /uploads/)
wget "https://your-supabase-url/storage/v1/object/public/photos/reports/xxx.jpg" -O test-photo.jpg

# Check EXIF data
exiftool test-photo.jpg
```

**Expected output for a CLEAN photo (metadata removed):**
```
ExifTool Version Number         : 12.40
File Name                       : test-photo.jpg
Directory                       : .
File Size                       : 283 KiB
File Modification Date/Time     : 2024:01:15 14:23:00+05:45
File Access Date/Time           : 2024:01:15 14:23:01+05:45
File Permissions                : rw-r--r--
File Type                       : JPEG
File Type Extension             : jpg
MIME Type                       : image/jpeg
Image Width                     : 1200
Image Height                    : 900
Encoding Process                : Baseline DCT, Huffman coding
Bits Per Sample                 : 8
Color Components                : 3
Y Cb Cr Sub Sampling            : YCbCr4:2:0 (2 2)
Image Size                      : 1200x900
Megapixels                      : 1.1
```

**Key things to check:**
- ✅ **NO** `GPS Position`, `GPS Latitude`, `GPS Longitude`
- ✅ **NO** `Make`, `Model`, `Software` (device info)
- ✅ **NO** `Date/Time Original`, `Create Date` (camera timestamp)
- ✅ **NO** `User Comment`, `Image Description`
- ✅ Only basic JPEG structure tags remain (File Type, Image Width/Height, Color info)

---

### Option 2: Online EXIF Viewer

1. Upload a test photo through your app (create a report or upload an after-photo as admin)
2. Download the uploaded photo from Supabase Storage public URL
3. Go to: https://exifdata.com/ or https://exif.regex.info/
4. Upload the downloaded photo
5. Check the results:
   - ✅ Should show "No EXIF data found" or only basic JPEG structure
   - ❌ If you see GPS, Camera Make/Model, or timestamps → EXIF was not stripped

---

### Option 3: Python Script (for batch testing)

```python
#!/usr/bin/env python3
"""Check EXIF metadata in a photo."""

from PIL import Image
import sys

def check_exif(filepath):
    img = Image.open(filepath)
    exif = img.getexif()
    
    if not exif:
        print(f"✅ CLEAN: {filepath} has NO EXIF data")
        return True
    
    print(f"⚠️  EXIF FOUND in {filepath}:")
    for tag_id, value in exif.items():
        tag_name = Image.ExifTags.TAGS.get(tag_id, tag_id)
        print(f"  {tag_name}: {value}")
    return False

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python check_exif.py <photo.jpg>")
        sys.exit(1)
    
    clean = check_exif(sys.argv[1])
    sys.exit(0 if clean else 1)
```

**Run:**
```bash
python check_exif.py downloaded-photo.jpg
```

---

## Testing Procedure

### 1. Take a photo with GPS + EXIF

Use your phone camera to take a photo with location services ON. This photo will have:
- GPS coordinates
- Device make/model (e.g. "Apple iPhone 14")
- Timestamp
- Possibly other metadata (lens info, flash, etc.)

### 2. Upload through SadakSathi

- **Report flow:** Create a new report, upload the photo
- **Admin flow:** Mark a report as fixed, upload an after-photo

### 3. Download the uploaded photo

- Production (Supabase): copy the photo URL from the report detail page or from Supabase dashboard
- Local dev: `http://localhost:8000/uploads/<filename>.jpg`

```bash
wget "<photo-url>" -O uploaded-photo.jpg
```

### 4. Verify EXIF is stripped

```bash
exiftool uploaded-photo.jpg | grep -iE "gps|make|model|date|time|software"
```

**Expected:** No matches (or only File Modification Date/Time, which is the OS timestamp, not camera EXIF).

**If you see GPS or device data:** The stripping failed — check that `core/photo.py` is being called and that the backend is redeployed.

---

## Browser Compression Verification

The browser compresses photos before upload. To verify:

1. Open browser DevTools → Network tab
2. Create a report and upload a large photo (e.g. 3 MB phone camera photo)
3. Watch the `POST /api/reports` request payload size
4. The uploaded file should be ~400 KB or less (unless the original was already smaller)

**Console log (optional):**

Add a debug line in `compressPhoto.js`:
```javascript
const compressed = await imageCompression(file, OPTIONS)
console.log(`[Compress] ${file.name}: ${(file.size / 1024).toFixed(0)} KB → ${(compressed.size / 1024).toFixed(0)} KB`)
```

---

## Expected Compression Chain

| Stage | Size | Format | EXIF? | Rotated? |
|-------|------|--------|-------|----------|
| Original (phone camera) | 3–8 MB | JPEG | YES (GPS, device, timestamp) | May be sideways (EXIF orientation flag) |
| After browser compress | ~400 KB | JPEG | YES (browser-image-compression preserves EXIF by default) | YES (library auto-rotates via exifOrientation) |
| After server `process_photo()` | ~300–500 KB | JPEG | **NO** (stripped) | YES (ImageOps.exif_transpose + re-save without exif=) |
| Stored in Supabase | Same as server output | JPEG | **NO** | YES |

**Key points:**
- Browser shrinks the file size (1600px max, ~400 KB target)
- Browser may preserve EXIF (depends on library version), but we don't rely on it
- **Server is the authority**: always strips EXIF before upload and AI analysis
- Photos are never uploaded sideways (browser + server both handle orientation)

---

## Common Issues

### EXIF still present after upload

**Diagnosis:**
1. Check that `core/photo.py` exists and has `process_photo()` defined
2. Check that `routes/reports.py` calls `photo_bytes = process_photo(raw)` before `upload_photo`
3. Check that `routes/admin.py` calls `photo_bytes = process_photo(contents)` before uploading after-photo
4. Restart the backend (PIL caches images; a stale process may still have the old code path)

**Test locally:**
```python
from core.photo import process_photo
with open("test-with-exif.jpg", "rb") as f:
    raw = f.read()
clean = process_photo(raw)
with open("test-clean.jpg", "wb") as out:
    out.write(clean)

# Then check test-clean.jpg with exiftool
```

---

### Photos uploaded sideways

**Diagnosis:**
- The browser's `browser-image-compression` library should handle this via `exifOrientation`
- The server's `ImageOps.exif_transpose()` is a safety net for files that slip through

**Fix:**
1. Confirm `browser-image-compression` is installed (`npm list browser-image-compression`)
2. Confirm the server calls `ImageOps.exif_transpose(img)` before resizing (see `core/photo.py`)
3. Test with a portrait photo taken on iPhone/Android

---

### File rejected: "Invalid image file"

**Diagnosis:**
- `process_photo()` raises HTTP 400 if Pillow cannot open the file
- This happens if the uploaded bytes are corrupt, truncated, or not an image at all

**Common causes:**
- User uploaded a PDF, video, or non-image file
- Network corruption during upload (rare)
- File extension spoofing (e.g. `.jpg` but content is actually `.exe`)

**Fix:**
- The frontend's `accept="image/*"` attribute on `<input>` should prevent most non-images
- The backend's MIME type check (`ALLOWED_TYPES`) catches the rest
- If a valid JPEG is rejected, check the backend logs for the PIL error message

---

## Summary

| What | Tool | Expected Result |
|------|------|-----------------|
| **No GPS** | `exiftool photo.jpg \| grep GPS` | No output |
| **No device info** | `exiftool photo.jpg \| grep -E "Make\|Model"` | No output |
| **No timestamps** | `exiftool photo.jpg \| grep "Date/Time Original"` | No output |
| **Photo is rotated correctly** | Open in browser/viewer | Portrait photos are upright, not sideways |
| **File size reduced** | Browser DevTools Network tab | ~400 KB or less (from MB-sized originals) |

---

## Privacy Impact

Stripping EXIF metadata protects reporter privacy:

- **GPS tags removed** → no one can reverse-lookup the reporter's home/work location from photo metadata
- **Device info removed** → no fingerprinting via camera model/serial
- **Timestamps removed** → cannot correlate report time with other activities

The app still records the report's GPS coordinates, but those are explicitly provided by the user (from the map pin) and can be blurred via the Privacy settings. EXIF GPS would be a hidden, uncontrollable leak.
