import { Link } from 'react-router-dom'
import { upvoteReport } from '../api/reports'
import { useAuth } from '../context/AuthContext'
import { useState } from 'react'
import { getPhotoUrl } from '../utils/photo'

const severityColor = {
  dangerous: '#8A1C12',
  serious:   '#7A5200',
  minor:     '#4B5563',
  // legacy fallbacks
  high:   '#8A1C12',
  medium: '#7A5200',
  low:    '#4B5563',
}

const severityLabel = {
  minor: 'Minor', serious: 'Serious', dangerous: 'Dangerous',
  low: 'Minor', medium: 'Serious', high: 'Dangerous',
}

// Status badge: use CSS variables for dark mode support
function StatusBadge({ status }) {
  if (status === 'in_progress') {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full font-medium"
        style={{ background: 'var(--color-status-progress-bg, #FFF8E1)', color: 'var(--color-status-progress-text, #7A5200)' }}>
        in progress
      </span>
    )
  }
  if (status === 'fixed') {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full font-medium"
        style={{ background: 'var(--color-status-fixed-bg, #F0FDF4)', color: 'var(--color-status-fixed, #15803D)' }}>
        fixed
      </span>
    )
  }
  // open / pending
  return (
    <span className="text-xs px-2 py-0.5 rounded-full font-medium"
      style={{ background: 'var(--color-status-open-bg, #FEF2F2)', color: 'var(--color-status-open, #B42318)' }}>
      {status?.replace('_', ' ') || 'open'}
    </span>
  )
}

export default function ReportCard({ report, onUpvote }) {
  const { user } = useAuth()
  const [upvoting, setUpvoting] = useState(false)

  const handleUpvote = async (e) => {
    e.preventDefault()
    if (!user || upvoting) return
    setUpvoting(true)
    try {
      const res = await upvoteReport(report.id)
      onUpvote && onUpvote(res.data)
    } finally {
      setUpvoting(false)
    }
  }

  return (
    <Link to={`/reports/${report.id}`} className="block">
      <div className="bg-sadak-card rounded-xl shadow-sm border border-sadak-border overflow-hidden hover:shadow-md transition-shadow">
        {report.photo_url && (
          <img
            src={getPhotoUrl(report.photo_url)}
            alt={report.title}
            className="w-full h-40 object-cover"
            onError={e => { e.target.style.display = 'none' }}
          />
        )}
        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold text-sadak-text text-sm leading-snug">{report.title}</h3>
            <button
              onClick={handleUpvote}
              className="flex items-center gap-1 text-xs text-sadak-muted hover:text-sadak-brand transition-colors shrink-0"
            >
              👍 {report.upvotes}
            </button>
          </div>

          {report.address && (
            <p className="text-xs text-sadak-muted mt-1 truncate">📍 {report.address}</p>
          )}

          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <span className="text-xs font-semibold" style={{ color: severityColor[report.severity] || severityColor.minor }}>
              {severityLabel[report.severity] || report.severity}
            </span>
            <StatusBadge status={report.status} />
          </div>

          <p className="text-xs text-sadak-muted mt-2">
            {new Date(report.created_at).toLocaleDateString()}
          </p>
        </div>
      </div>
    </Link>
  )
}
