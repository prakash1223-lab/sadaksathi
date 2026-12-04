/**
 * Browser-side photo compression.
 *
 * Uses browser-image-compression to resize and compress before upload:
 * - Max 1600px on the longest side
 * - Target ~400 KB (maxSizeMB: 0.4)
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
  maxWidthOrHeight: 1600,  // longest side
  useWebWorker: true,      // non-blocking
  fileType: 'image/jpeg',  // always output JPEG
  initialQuality: 0.82,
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
