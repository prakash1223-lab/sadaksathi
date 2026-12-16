import { useState, useEffect } from 'react'
import { getPhotoUrl } from '../utils/photo'

export const AVATAR_BG = '#E4D9CE'
export const AVATAR_FG = '#111111'

function getInitialsFontSize(size) {
  return Math.max(10, size * 0.36)
}

export default function Avatar({ url, initials, size = 40, variant = 'tint', className = '' }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [url])

  const resolvedUrl = url ? getPhotoUrl(url) : null
  const showImage = resolvedUrl && !failed

  const circleStyle = {
    width: size,
    height: size,
    minWidth: size,
    minHeight: size,
    fontSize: getInitialsFontSize(size),
  }

  if (variant === 'brand') {
    circleStyle.background = 'var(--color-sadak-brand, #C2410C)'
    circleStyle.color = '#ffffff'
  } else {
    circleStyle.background = AVATAR_BG
    circleStyle.color = AVATAR_FG
  }

  if (showImage) {
    return (
      <img
        src={resolvedUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={`rounded-full object-cover shrink-0 ${className}`}
        style={{ width: size, height: size, minWidth: size, minHeight: size }}
      />
    )
  }

  return (
    <div
      className={`rounded-full flex items-center justify-center font-bold shrink-0 select-none ${className}`}
      style={circleStyle}
      aria-hidden="true"
    >
      {initials}
    </div>
  )
}
