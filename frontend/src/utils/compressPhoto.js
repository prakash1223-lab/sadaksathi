/**
 * Browser-side photo compression.
 *
 * Pipeline (phone photo ~3000×4000 px, ~3-5 MB JPEG):
 *   1. Raw file from <input>:          ~3000×4000 px, ~3-5 MB
 *   2. After compressPhoto():          ≤1280px longest side, ~200-400 KB JPEG
 *   3. Upload to backend process_photo: ≤1280px longest side, quality 80, ~200-400 KB JPEG
 *   4. Stored in Supabase:             same as step 3 (server re-saves at 1280/80)
 *
 * Uses browser-image-compression to resize and compress before upload:
 * - Max 1280px on the longest side (matches backend MAX_SIDE)
 * - Target ~400 KB (maxSizeMB: 0.4)
 * - JPEG quality 0.80 (matches backend JPEG_QUALITY 80)
 * - Output: JPEG via useWebWorker for non-blocking compression
 *
 * Camera photos taken on Android/iPhone often carry EXIF orientation data
 * (rotation flag instead of actual rotated pixels). The library's
 * exifOrientation handling normalises this so the preview and upload are
 * right-side-up.  The server also applies ImageOps.exif_transpose() as a
 * safety net for any file that slips through.
 *
 * Returns the compressed File on success, or the original file if
 * compression fails (the backend enforces 5 MB as a hard cap).
 */

import imageCompression from 'browser-image-compression'

const OPTIONS = {
  maxSizeMB: 0.4,          // ~400 KB target
  maxWidthOrHeight: 1280,  // longest side (was 1600; reduced to match backend 1280px cap)
  useWebWorker: true,      // non-blocking
  fileType: 'image/jpeg',  // always output JPEG
  initialQuality: 0.80,    // was 0.82; reduced to match backend quality 80
}

/**
 * @param {File} file  — the raw file from an <input type="file">
 * @returns {Promise<File>}  — compressed JPEG, or original file on failure
 */
export async function compressPhoto(file) {
  try {
    const compressed = await imageCompression(file, OPTIONS)
    // browser-image-compression may return a Blob; wrap it as a named File
    // so FormData gives it a sensible filename with a .jpg extension.
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg'
    return new File([compressed], name, { type: 'image/jpeg' })
  } catch (err) {
    console.warn('[compressPhoto] compression failed, using original:', err)
    return file
  }
}
