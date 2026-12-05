// Severity text colors:
//   dangerous → #8A1C12 (dark red)
//   serious   → #7A5200 (dark amber)
//   minor     → #4B5563 (grey)
// Never green — green means Fixed.

const SEV_COLOR = {
  dangerous: '#8A1C12',
  serious:   '#7A5200',
  minor:     '#4B5563',
  // legacy fallbacks
  high:   '#8A1C12',
  medium: '#7A5200',
  low:    '#4B5563',
}

const SEV_LABEL = {
  minor: 'Minor', serious: 'Serious', dangerous: 'Dangerous',
  low: 'Minor', medium: 'Serious', high: 'Dangerous',
}

export default function SeverityBadge({ severity }) {
  const color = SEV_COLOR[severity] || SEV_COLOR.minor
  const label = SEV_LABEL[severity] || severity
  return (
    <span
      className="inline-block text-xs font-semibold"
      style={{ color }}
    >
      {label}
    </span>
  )
}
