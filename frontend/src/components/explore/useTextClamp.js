import { useState, useEffect, useRef } from 'react'

/**
 * useTextClamp — returns [ref, isClamped, resetExpanded].
 *
 * Attach `ref` to the <p> element that has `line-clamp-N`.
 * `isClamped` is true when the paragraph's scrollHeight exceeds its
 * clientHeight, meaning the clamp is actually cutting text.
 * Re-checks whenever the element's width changes (ResizeObserver) or
 * when any value in `deps` changes (e.g. the current language).
 *
 * Usage:
 *   const [pRef, isClamped] = useTextClamp([lang])
 *   <p ref={pRef} className={isClamped && !expanded ? 'line-clamp-5' : ''}>…</p>
 *   {isClamped && !expanded && <button onClick={() => setExpanded(true)}>See more</button>}
 *
 * Note: the measurement runs after the browser has painted with the clamp
 * applied, so it is accurate. When `expanded` is true the caller removes
 * the line-clamp class, so the ref still exists but the check is not needed.
 */
export function useTextClamp(deps = []) {
  const ref = useRef(null)
  const [isClamped, setIsClamped] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    function measure() {
      // scrollHeight > clientHeight only when content overflows the box.
      setIsClamped(el.scrollHeight > el.clientHeight)
    }

    measure()

    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return [ref, isClamped]
}
