import { useNavigate, Link } from 'react-router-dom'
import { ThumbsUp, MessageCircle, Share2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { t } from '../../i18n'
import { timeAgo } from '../../utils/time'

// Map category keys to display labels (English and Nepali)
const CAT_LABELS = {
  roads:                 { en: 'Roads',        ne: 'सडक' },
  streetlights_property: { en: 'Streetlights', ne: 'सडकबत्ती' },
  public_safety:         { en: 'Safety',       ne: 'सुरक्षा' },
  garbage:               { en: 'Garbage',      ne: 'फोहोर' },
  environment:           { en: 'Environment',  ne: 'वातावरण' },
}

const STATUS_STYLES = {
  pending:     { en: 'Open',        ne: 'खुला',       cls: 'text-[#B42318] bg-[#FDE7E5]' },
  in_progress: { en: 'In progress', ne: 'प्रक्रियामा', cls: 'text-[#7A5200] bg-[#FFF1CC]' },
  fixed:       { en: 'Fixed',       ne: 'समाधान',     cls: 'text-[#15803D] bg-[#F0FDF4]' },
}

function initials(name = '') {
  const p = (name || '').trim().split(' ')
  return p.length >= 2
    ? (p[0][0] + p[p.length - 1][0]).toUpperCase()
    : (name || '').slice(0, 2).toUpperCase() || '?'
}

/**
 * ExploreCard renders one report card for the explore feed.
 * Props: { report, lang, onUpvote }
 */
export default function ExploreCard({ report, lang = 'en', onUpvote }) {
  const navigate = useNavigate()
  const { isLoggedIn, user } = useAuth()

  const status = STATUS_STYLES[report.status] || STATUS_STYLES.pending
  const catEntry = report.category ? CAT_LABELS[report.category] : null
  const categoryLabel = catEntry
    ? (catEntry[lang] || catEntry.en)
    : (report.damage_type ? (lang === 'ne' ? 'सडक' : 'Roads') : null)

  // Show Nepali area name when available and language is Nepali
  const areaDisplay = (lang === 'ne' && report.area_name_ne) ? report.area_name_ne : report.area_name

  const isOwn = user && user.id === report.reporter_id
  const upvoteDisabled = isOwn || report.has_upvoted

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
    const title = report.title || 'SadakSathi Report'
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
      className="bg-white rounded-2xl border border-[#E4E2DD] shadow-sm p-4 mb-3 cursor-pointer hover:shadow-md transition-shadow"
      onClick={handleCardClick}
      role="article"
    >
      {/* Header row */}
      <div className="flex items-start gap-3 mb-3">
        {/* Avatar */}
        <div className="w-9 h-9 rounded-full bg-[#C2410C] flex items-center justify-center text-white text-xs font-bold shrink-0">
          {initials(report.reporter?.name)}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-[#111111] truncate">
              {report.reporter?.name || t('aCitizen', lang)}
            </span>
            <span className="text-xs text-[#4B5563]">{timeAgo(report.created_at, lang)}</span>
          </div>
          {areaDisplay && (
            <p className="text-xs text-[#4B5563] truncate">{areaDisplay}</p>
          )}
        </div>

        {/* Status pill */}
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${status.cls}`}>
          {status[lang] || status.en}
        </span>
      </div>

      {/* Description */}
      {report.description && (
        <p className="text-sm text-[#111111] mb-3 line-clamp-3 leading-relaxed">
          {report.description}
        </p>
      )}

      {/* Photo */}
      {report.photo_url && (
        <div className="relative rounded-xl overflow-hidden mb-3 bg-[#F4ECE6]">
          <img
            src={report.photo_url}
            alt={report.area_name || 'Report photo'}
            className="w-full h-48 md:h-[360px] object-cover"
            loading="lazy"
            onError={(e) => { e.currentTarget.parentElement.style.display = 'none' }}
          />
          {areaDisplay && (
            <span className="absolute bottom-2 left-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded-full">
              {areaDisplay}
            </span>
          )}
        </div>
      )}

      {/* Category chip */}
      {categoryLabel && (
        <div className="mb-3">
          <span className="inline-block px-2.5 py-1 rounded-full text-xs font-medium bg-[#F4ECE6] text-[#C2410C] border border-[#E4E2DD]">
            {categoryLabel}
          </span>
        </div>
      )}

      {/* Footer row */}
      <div className="flex items-center gap-4 pt-1 border-t border-[#F4ECE6]">
        {/* Upvote */}
        <button
          onClick={handleUpvote}
          disabled={upvoteDisabled}
          className={`flex items-center gap-1.5 text-xs font-medium transition-colors ${
            report.has_upvoted
              ? 'text-[#C2410C]'
              : 'text-[#4B5563] hover:text-[#C2410C]'
          } ${upvoteDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          aria-label="Upvote"
        >
          <ThumbsUp size={15} className={report.has_upvoted ? 'fill-[#C2410C]' : ''} />
          <span>{report.upvotes ?? 0}</span>
        </button>

        {/* Comment count — links to report detail */}
        <Link
          to={`/reports/${report.id}`}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 text-xs text-[#4B5563] hover:text-[#C2410C] transition-colors font-medium"
          aria-label="Comments"
        >
          <MessageCircle size={15} />
          <span>{report.comment_count ?? 0}</span>
        </Link>

        {/* Share */}
        <button
          onClick={handleShare}
          className="flex items-center gap-1.5 text-xs text-[#4B5563] hover:text-[#C2410C] transition-colors font-medium ml-auto"
          aria-label="Share"
        >
          <Share2 size={15} />
          <span>{t('share', lang)}</span>
        </button>
      </div>
    </div>
  )
}
