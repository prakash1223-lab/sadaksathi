import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { ThumbsUp, MessageCircle, Share2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { t } from '../../i18n'
import { timeAgo } from '../../utils/time'
import Avatar from '../Avatar'
import AuthorLink from '../AuthorLink'
import PostPhotos from '../PostPhotos'

// Map category keys to display labels (English and Nepali)
const CAT_LABELS = {
  roads:                 { en: 'Roads',        ne: 'सडक' },
  streetlights_property: { en: 'Streetlights', ne: 'सडकबत्ती' },
  public_safety:         { en: 'Safety',       ne: 'सुरक्षा' },
  garbage:               { en: 'Garbage',      ne: 'फोहोर' },
  environment:           { en: 'Environment',  ne: 'वातावरण' },
}

function initials(name = '') {
  const p = (name || '').trim().split(' ')
  return p.length >= 2
    ? (p[0][0] + p[p.length - 1][0]).toUpperCase()
    : (name || '').slice(0, 2).toUpperCase() || '?'
}

// Status badge — dark mode uses CSS variables for colored backgrounds
function StatusBadge({ status, lang = 'en' }) {
  if (status === 'in_progress') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
        style={{ background: 'var(--color-status-progress-bg, #FFF8E1)', color: 'var(--color-status-progress-text, #7A5200)' }}>
        {lang === 'ne' ? 'प्रक्रियामा' : 'In progress'}
      </span>
    )
  }
  if (status === 'fixed') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
        style={{ background: 'var(--color-status-fixed-bg, #F0FDF4)', color: 'var(--color-status-fixed, #15803D)' }}>
        {lang === 'ne' ? 'समाधान' : 'Fixed'}
      </span>
    )
  }
  // open / pending
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
      style={{ background: 'var(--color-status-open-bg, #FDE7E5)', color: 'var(--color-status-open, #B42318)' }}>
      {lang === 'ne' ? 'खुला' : 'Open'}
    </span>
  )
}

/**
 * ExploreCard renders one report card for the explore feed.
 * Props: { report, lang, onUpvote }
 */
export default function ExploreCard({ report, lang = 'en', onUpvote }) {
  const navigate = useNavigate()
  const { isLoggedIn, user } = useAuth()

  const catEntry = report.category ? CAT_LABELS[report.category] : null
  const categoryLabel = catEntry
    ? (catEntry[lang] || catEntry.en)
    : (report.damage_type ? (lang === 'ne' ? 'सडक' : 'Roads') : null)

  // Show Nepali area name when available and language is Nepali
  const areaDisplay = (lang === 'ne' && report.area_name_ne) ? report.area_name_ne : report.area_name

  const isOwn = user && user.id === report.reporter_id
  const upvoteDisabled = isOwn || report.has_upvoted

  const [photoFailed, setPhotoFailed] = useState(false)

  const handleCardClick = (e) => {
    // Don't navigate if user clicked a button/link inside the card
    if (e.target.closest('button, a')) return
    navigate(`/reports/${report.id}`)
  }

  const handleUpvote = (e) => {
    e.stopPropagation()
    if (!isLoggedIn) {
      navigate('/login')
      return
    }
    if (!upvoteDisabled) {
      onUpvote(report.id)
    }
  }

  const handleShare = async (e) => {
    e.stopPropagation()
    const url = `${window.location.origin}/reports/${report.id}`
    const title = report.title || 'Tole Sathi Report'
    if (navigator.share) {
      try {
        await navigator.share({ title, url })
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(url)
        window.dispatchEvent(new CustomEvent('global-toast', {
          detail: { message: t('linkCopied', lang), type: 'info' },
        }))
      } catch {
        window.dispatchEvent(new CustomEvent('global-toast', {
          detail: { message: t('failedCopyLink', lang), type: 'error' },
        }))
      }
    }
  }

  return (
    <div
      className="bg-sadak-card rounded-2xl border border-sadak-border shadow-sm mb-3 cursor-pointer hover:shadow-md transition-shadow overflow-hidden"
      onClick={handleCardClick}
      role="article"
    >
      {/* Padded header + description */}
      <div className="px-4 pt-4">
      {/* Header row */}
      <div className="flex items-start gap-3 mb-3">
        {/* Avatar */}
        <AuthorLink publicId={report.reporter?.public_id} stopCardClick>
          <Avatar url={report.reporter?.avatar_url} initials={initials(report.reporter?.name)} size={36} variant="brand" tabIndex={-1} aria-hidden />
        </AuthorLink>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <AuthorLink
              publicId={report.reporter?.public_id}
              stopCardClick
              className="font-semibold text-sm text-sadak-text truncate"
            >
              {report.reporter?.name || t('aCitizen', lang)}
            </AuthorLink>
            <span className="text-xs text-sadak-muted">{timeAgo(report.created_at, lang)}</span>
          </div>
          {areaDisplay && (
            <p className="text-xs text-sadak-muted truncate">{areaDisplay}</p>
          )}
        </div>

        {/* Status pill */}
        <StatusBadge status={report.status} lang={lang} />
      </div>

      {/* Description */}
      {report.description && (
        <p className="text-sm text-sadak-text mb-3 line-clamp-3 leading-relaxed">
          {report.description}
        </p>
      )}
      </div>{/* end padded header */}

      {/* Photo — edge to edge, with area label overlay */}
      {report.photo_url && !photoFailed && (
        <div className="relative mb-0">
          <PostPhotos
            urls={[report.photo_url]}
            alt={report.area_name || 'Report photo'}
            onAllFailed={() => setPhotoFailed(true)}
          />
          {areaDisplay && (
            <span className="absolute bottom-2 left-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded-full pointer-events-none">
              {areaDisplay}
            </span>
          )}
        </div>
      )}

      {/* Padded footer */}
      <div className="px-4 pt-3 pb-4">
      {/* Category chip */}
      {categoryLabel && (
        <div className="mb-3">
          <span className="inline-block px-2.5 py-1 rounded-full text-xs font-medium bg-sadak-tint text-sadak-brand border border-sadak-border">
            {categoryLabel}
          </span>
        </div>
      )}

      {/* Footer row */}
      <div className="flex items-center gap-4 pt-1 border-t border-sadak-tint">
        {/* Upvote */}
        <button
          onClick={handleUpvote}
          disabled={upvoteDisabled}
          className={`flex items-center gap-1.5 text-xs font-medium transition-colors ${
            report.has_upvoted
              ? 'text-sadak-brand'
              : 'text-sadak-muted hover:text-sadak-brand'
          } ${upvoteDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          aria-label="Upvote"
        >
          <ThumbsUp size={15} className={report.has_upvoted ? 'fill-sadak-brand' : ''} />
          <span>{report.upvotes ?? 0}</span>
        </button>

        {/* Comment count — links to report detail */}
        <Link
          to={`/reports/${report.id}`}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 text-xs text-sadak-muted hover:text-sadak-brand transition-colors font-medium"
          aria-label="Comments"
        >
          <MessageCircle size={15} />
          <span>{report.comment_count ?? 0}</span>
        </Link>

        {/* Share */}
        <button
          onClick={handleShare}
          className="flex items-center gap-1.5 text-xs text-sadak-muted hover:text-sadak-brand transition-colors font-medium ml-auto"
          aria-label="Share"
        >
          <Share2 size={15} />
          <span>{t('share', lang)}</span>
        </button>
      </div>
      </div>{/* end padded footer */}
    </div>
  )
}
