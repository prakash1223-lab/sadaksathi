import { useState, useRef } from 'react'

/**
 * PostPhotos — Facebook-style photo grid.
 *
 * Props:
 *   urls          string[]   Full image URLs (already resolved).
 *   alt           string     Base alt text; each photo gets " N" appended.
 *   onPhotoClick  (i) => void  Optional; called with the 0-based index.
 *
 * Layout rules:
 *   1 photo  — full width, aspect ratio clamped 0.8–1.91, object-cover.
 *              Uses 4:3 placeholder ratio while loading.
 *              md and up: max-height 600px (overflow-hidden clips the wrapper).
 *   2 photos — two equal columns, both 4:5, 2px gap.
 *   3 photos — first full width at 1.91:1, the other two as squares below, 2px gap.
 *
 * A photo that fails to load is hidden; the survivors re-arrange automatically
 * because the visible array is derived from state.
 *
 * No rounded corners (the caller's card clips if it wants rounding).
 */
export default function PostPhotos({ urls = [], alt = 'Photo', onPhotoClick, onAllFailed }) {
  // Track which indices have hard-errored so we can hide them.
  const [errored, setErrored] = useState(() => new Set())
  // Track which indices have loaded so we know the natural ratio.
  const [loaded, setLoaded] = useState(() => new Set())
  // naturalRatio[i] = naturalWidth / naturalHeight for index i
  const ratioRef = useRef({})

  const handleError = (i) => setErrored((prev) => { const s = new Set(prev); s.add(i); return s })
  const handleLoad = (e, i) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget
    if (w && h) ratioRef.current[i] = w / h
    setLoaded((prev) => { const s = new Set(prev); s.add(i); return s })
  }

  // Only the URLs that haven't errored yet, keeping original indices for onPhotoClick.
  const visible = urls
    .map((url, origIdx) => ({ url, origIdx }))
    .filter(({ origIdx }) => !errored.has(origIdx))

  if (visible.length === 0) {
    onAllFailed?.()
    return null
  }

  const clickHandler = onPhotoClick
    ? (origIdx) => (e) => { e.stopPropagation(); onPhotoClick(origIdx) }
    : null

  // ── 1 photo ───────────────────────────────────────────────────────────────
  if (visible.length === 1) {
    const { url, origIdx } = visible[0]
    const isLoaded = loaded.has(origIdx)
    const ratio = ratioRef.current[origIdx]

    // While loading, use 4:3. After load, clamp to [0.8, 1.91].
    const effectiveRatio = isLoaded && ratio
      ? Math.min(1.91, Math.max(0.8, ratio))
      : 4 / 3

    // CSS aspect-ratio drives the wrapper height naturally; the browser respects
    // md:max-h-[600px] and clips the overflow, which works correctly with
    // aspect-ratio (unlike the old padding-bottom percentage trick).

    return (
      <div
        className="w-full md:max-h-[600px] overflow-hidden"
        style={{ position: 'relative', aspectRatio: effectiveRatio }}
      >
        <img
          src={url}
          alt={alt}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover"
          style={{ cursor: clickHandler ? 'pointer' : undefined }}
          onLoad={(e) => handleLoad(e, origIdx)}
          onError={() => handleError(origIdx)}
          onClick={clickHandler ? clickHandler(origIdx) : undefined}
        />
      </div>
    )
  }

  // ── 2 photos ──────────────────────────────────────────────────────────────
  if (visible.length === 2) {
    return (
      <div className="grid grid-cols-2" style={{ gap: '2px' }}>
        {visible.map(({ url, origIdx }) => (
          <div
            key={origIdx}
            className="overflow-hidden"
            style={{ aspectRatio: '4/5', position: 'relative' }}
          >
            <img
              src={url}
              alt={`${alt} ${origIdx + 1}`}
              loading="lazy"
              className="w-full h-full object-cover"
              style={{ cursor: clickHandler ? 'pointer' : undefined }}
              onLoad={(e) => handleLoad(e, origIdx)}
              onError={() => handleError(origIdx)}
              onClick={clickHandler ? clickHandler(origIdx) : undefined}
            />
          </div>
        ))}
      </div>
    )
  }

  // ── 3 photos (also the fallback for 3+) ──────────────────────────────────
  const [first, ...rest] = visible.slice(0, 3)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      {/* First photo: 1.91:1 */}
      <div
        className="w-full overflow-hidden"
        style={{ aspectRatio: '1.91/1', position: 'relative' }}
      >
        <img
          src={first.url}
          alt={`${alt} 1`}
          loading="lazy"
          className="w-full h-full object-cover"
          style={{ cursor: clickHandler ? 'pointer' : undefined }}
          onLoad={(e) => handleLoad(e, first.origIdx)}
          onError={() => handleError(first.origIdx)}
          onClick={clickHandler ? clickHandler(first.origIdx) : undefined}
        />
      </div>
      {/* Two squares below */}
      <div className="grid grid-cols-2" style={{ gap: '2px' }}>
        {rest.map(({ url, origIdx }) => (
          <div
            key={origIdx}
            className="overflow-hidden"
            style={{ aspectRatio: '1/1', position: 'relative' }}
          >
            <img
              src={url}
              alt={`${alt} ${origIdx + 1}`}
              loading="lazy"
              className="w-full h-full object-cover"
              style={{ cursor: clickHandler ? 'pointer' : undefined }}
              onLoad={(e) => handleLoad(e, origIdx)}
              onError={() => handleError(origIdx)}
              onClick={clickHandler ? clickHandler(origIdx) : undefined}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
