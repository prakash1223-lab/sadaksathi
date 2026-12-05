const colors = {
  minor:     'bg-yellow-100 text-yellow-800 border-yellow-200',
  serious:   'bg-orange-100 text-orange-800 border-orange-200',
  dangerous: 'bg-red-100 text-red-800 border-red-200',
  // legacy fallbacks
  low:    'bg-yellow-100 text-yellow-800 border-yellow-200',
  medium: 'bg-orange-100 text-orange-800 border-orange-200',
  high:   'bg-red-100 text-red-800 border-red-200',
}

const labels = {
  minor: 'Minor', serious: 'Serious', dangerous: 'Dangerous',
  low: 'Minor', medium: 'Serious', high: 'Dangerous',
}

export default function SeverityBadge({ severity }) {
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full border font-semibold ${colors[severity] || colors.serious}`}>
      {labels[severity] || severity}
    </span>
  )
}
