import { API_BASE } from '../api/client'

/**
 * Resolve a report photo URL to something <img src> can use.
 *
 * - Supabase / absolute URLs (start with "http"): returned as-is.
 * - data: URLs (old base64 inline):               returned as-is.
 * - Relative /uploads/... paths (local dev):      prefixed with VITE_API_URL.
 * - null / undefined / empty:                     returns null.
 */
export function getPhotoUrl(url) {
  if (!url) return null
  if (url.startsWith('http') || url.startsWith('data:')) return url
  return `${API_BASE}${url}`
}
