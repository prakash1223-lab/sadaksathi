import { useState } from 'react'
import { useTextClamp } from './useTextClamp'
import { useNavigate } from 'react-router-dom'
import { ThumbsUp, MessageCircle, Share2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { t } from '../../i18n'
import { timeAgo } from '../../utils/time'
import Avatar from '../Avatar'
import AuthorLink from '../AuthorLink'
import PostPhotos from '../PostPhotos'
import CommentsSheet from './CommentsSheet'

// Map category keys to display labels
const CAT_LABELS = {
  roads:                 { en: 'Roads',        ne: 'सडक' },
  streetlights_property: { en: 'Streetlights', ne: 'सडकबत्ती' },
  public_safety:         { en: 'Safety',       ne: 'सुरक्षा' },
  garbage:               { en: 'Garbage',      ne: 'फोहोर' },
  environment:           { en: 'Environment',  ne: 'वातावरण' },
}

function reporterInitials(name = '') {
  const parts = (name || '').trim().split(' ').filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  return (name || '').slice(0, 2).toUpperCase() || '?'
}

// Status badge — uses CSS variables so dark mode works
function StatusBadge({ status, lang = 'en' }) {
  if (status === 'in_progress') {
    return (
      <span
        className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
        style={{ background: 'var(--color-status-progress-bg, #FFF8E1)', color: 'var(--color-status-progress-text, #7A5200)' }}
      >
        {lang === 'ne' ? 'प्रक्रियामा' : 'In progress'}
      </span>
    )
  }
  if (status === 'fixed') {
    return (
      <span
        className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
        style={{ background: 'var(--color-status-fixed-bg, #F0FDF4)', color: 'var(--color-status-fixed, #15803D)' }}
      >
        {lang === 'ne' ? 'समाधान' : 'Fixed'}
      </span>
    )
  }
  return (
    <span
      className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
      style={{ background: 'var(--color-status-open-bg, #FBEAE9)', color: 'var(--color-status-open, #B42318)' }}
    >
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
  const [expanded, setExpanded]       = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [localCommentCount, setLocalCommentCount] = useState(null)

  // Measure whether the paragraph is actually cut by line-clamp-5.
  const [textRef, isClamped] = useTextClamp([lang])

  const handleCardClick = (e) => {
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
      try { await navigator.share({ title, url }) } catch {}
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

  // Text size rules: no photo and ≤100 chars → 22px, otherwise 15px
  const hasPhoto = report.photo_url && !photoFailed
  const descText = report.description || ''
  const isShortNoPhoto = !hasPhoto && descText.length <= 100
  const textSizeClass  = isShortNoPhoto ? 'text-[22px] leading-snug' : 'text-[15px] leading-relaxed'
  const showSeeMore = !isShortNoPhoto && isClamped && !expanded

  const upvoteCount   = report.upvotes ?? 0
  const commentCount  = localCommentCount ?? (report.comment_count ?? 0)

  const handleOpenComments = (e) => {
    e.stopPropagation()
    setCommentsOpen(true)
  }

  return (
    <div
      className={[
        'bg-sadak-card cursor-pointer overflow-hidden',
        // Mobile: full-width, no rounding, only top + bottom border
        'border-t border-b border-sadak-border',
        // md+: rounded bordered card
        'md:rounded-2xl md:border md:shadow-sm md:hover:shadow-md md:transition-shadow',
      ].join(' ')}
      onClick={handleCardClick}
      role="article"
    >
      {/* ── Padded header + description ── */}
      <div className="px-4 pt-4">

        {/* Header row */}
        <div className="flex items-start gap-3 mb-1">
          {/* 40px avatar */}
          <AuthorLink publicId={report.reporter?.public_id} stopCardClick>
            <Avatar
              url={report.reporter?.avatar_url}
              initials={reporterInitials(report.reporter?.name)}
              size={40}
              variant="brand"
              tabIndex={-1}
              aria-hidden
            />
          </AuthorLink>

          <div className="flex-1 min-w-0">
            {/* Bold 15px name */}
            <AuthorLink
              publicId={report.reporter?.public_id}
              stopCardClick
              className="font-bold text-[15px] text-sadak-text block leading-tight"
            >
              {report.reporter?.name || t('aCitizen', lang)}
            </AuthorLink>
            {/* Meta: time · category · area */}
            <p className="text-xs text-sadak-muted mt-0.5 leading-snug">
              {[
                timeAgo(report.created_at, lang),
                categoryLabel,
                areaDisplay,
              ].filter(Boolean).join(' · ')}
            </p>
          </div>

          {/* Status pill */}
          <StatusBadge status={report.status} lang={lang} />
        </div>

        {/* Description */}
        {descText && (
          <div className="mb-3 mt-2">
            <p
              ref={textRef}
              className={[
                textSizeClass,
                'text-sadak-text whitespace-pre-line',
                !isShortNoPhoto && !expanded ? 'line-clamp-5' : '',
              ].join(' ')}
            >
              {descText}
            </p>
            {showSeeMore && (
              <button
                onClick={(e) => { e.stopPropagation(); setExpanded(true) }}
                className="mt-0.5 text-[15px] text-sadak-brand font-medium hover:underline min-h-[44px] flex items-center"
              >
                {t('seeMore', lang)}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Photo — edge to edge ── */}
      {report.photo_url && !photoFailed && (
        <PostPhotos
          urls={[report.photo_url]}
          alt={report.area_name || 'Report photo'}
          onAllFailed={() => setPhotoFailed(true)}
        />
      )}

      {/* ── Padded footer ── */}
      <div className="px-4 pt-3 pb-3">

        {/* Counts line: helpful on left, comments on right */}
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-sadak-muted">
            {upvoteCount > 0 && (
              <>
                {upvoteCount}{' '}
                {t(upvoteCount === 1 ? 'helpfulCountOne' : 'helpfulCount', lang).replace('{n}', upvoteCount).replace(/^\d+\s/, '')}
              </>
            )}
          </span>
          {commentCount > 0 && (
            <button
              onClick={handleOpenComments}
              className="text-xs text-sadak-muted hover:underline"
            >
              {commentCount === 1
                ? t('commentCountOne', lang).replace('{n}', commentCount)
                : t('commentCount', lang).replace('{n}', commentCount)}
            </button>
          )}
        </div>

        {/* Divider */}
        <div className="border-t border-sadak-border mb-1" />

        {/* Button row: Helpful | Comment | Share — equal width */}
        <div className="flex items-stretch">
          {/* Helpful (upvote) */}
          <button
            onClick={handleUpvote}
            disabled={upvoteDisabled}
            className={[
              'flex-1 flex items-center justify-center gap-2 py-2 text-[15px] font-medium rounded-xl transition-colors min-h-[44px]',
              report.has_upvoted
                ? 'text-sadak-brand'
                : 'text-sadak-muted hover:bg-sadak-tint hover:text-sadak-brand',
              upvoteDisabled && !report.has_upvoted ? 'opacity-50 cursor-not-allowed' : '',
            ].join(' ')}
            aria-label={t('helpfulButton', lang)}
          >
            <ThumbsUp size={18} className={report.has_upvoted ? 'fill-sadak-brand' : ''} />
            <span>{t('helpfulButton', lang)}</span>
          </button>

          {/* Comment — opens CommentsSheet */}
          <button
            onClick={handleOpenComments}
            className="flex-1 flex items-center justify-center gap-2 py-2 text-[15px] font-medium text-sadak-muted hover:bg-sadak-tint hover:text-sadak-brand rounded-xl transition-colors min-h-[44px]"
            aria-label={t('commentButton', lang)}
          >
            <MessageCircle size={18} />
            <span>{t('commentButton', lang)}</span>
          </button>

          {/* Share */}
          <button
            onClick={handleShare}
            className="flex-1 flex items-center justify-center gap-2 py-2 text-[15px] font-medium text-sadak-muted hover:bg-sadak-tint hover:text-sadak-brand rounded-xl transition-colors min-h-[44px]"
            aria-label={t('share', lang)}
          >
            <Share2 size={18} />
            <span>{t('share', lang)}</span>
          </button>
        </div>
      </div>

      {/* CommentsSheet — portalled, keyed to this report */}
      <CommentsSheet
        open={commentsOpen}
        reportId={String(report.id)}
        onClose={() => setCommentsOpen(false)}
        onCountChange={(n) => setLocalCommentCount(n)}
      />
    </div>
  )
}
