import { useState } from 'react'
import { useTextClamp } from './useTextClamp'
import { useNavigate, Link } from 'react-router-dom'
import {
  MoreVertical,
  Flag,
  Check,
  Share2,
  Lightbulb,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { t } from '../../i18n'
import { wardLabel } from '../../utils/wards'
import { MUNICIPALITIES } from '../../utils/wards'
import { getPhotoUrl } from '../../utils/photo'
import { timeAgo } from '../../utils/time'
import FlagSheet from '../FlagSheet'
import Avatar from '../Avatar'
import AuthorLink from '../AuthorLink'
import PostPhotos from '../PostPhotos'
import SuggestionsSheet from './SuggestionsSheet'

const TOPIC_KEYS = {
  water:       'topicWater',
  garbage:     'topicGarbage',
  roads:       'topicRoads',
  electricity: 'topicElectricity',
  noise:       'topicNoise',
  safety:      'topicSafety',
  other:       'topicOther',
}

/**
 * Strip the municipality suffix from area_name to avoid showing it twice
 * alongside the ward label.
 *
 * Rules:
 *  - Compare case-insensitively against both English and Nepali municipality names.
 *  - If area_name ends with the municipality name (after trimming), remove it
 *    along with any preceding separator (", " or " · " etc.).
 *  - If nothing is left after removal, return ''.
 */
function stripMuniFromArea(areaName, municipality) {
  if (!areaName || !municipality) return areaName || ''
  const entry = MUNICIPALITIES.find(m => m.en === municipality)
  const names = entry ? [entry.en, entry.ne] : [municipality]
  for (const name of names) {
    if (!name) continue
    // Case-insensitive suffix check
    const idx = areaName.toLowerCase().lastIndexOf(name.toLowerCase())
    if (idx === -1) continue
    if (idx + name.length !== areaName.length) continue
    // It ends with the municipality name — strip it
    const before = areaName.slice(0, idx).replace(/[\s,·\-]+$/, '').trim()
    return before
  }
  return areaName
}

/**
 * Build the post meta string: "time · area · Ward N, Municipality"
 * Never show the municipality twice.
 */
function postMeta(post, lang) {
  const parts = []
  parts.push(timeAgo(post.created_at, lang))

  const rawArea = lang === 'ne' && post.area_name_ne ? post.area_name_ne : post.area_name
  if (rawArea) {
    const area = stripMuniFromArea(rawArea, post.municipality)
    if (area) parts.push(area)
  }

  if (post.municipality) {
    const entry = MUNICIPALITIES.find(m => m.en === post.municipality)
    const muniName = entry ? (lang === 'ne' ? entry.ne : entry.en) : post.municipality
    const ward = post.ward ?? null
    if (ward) {
      // "वडा N, Municipality"
      const wardPart = lang === 'ne' ? `वडा\u00A0${ward}` : `Ward ${ward}`
      parts.push(`${wardPart}, ${muniName}`)
    } else {
      parts.push(muniName)
    }
  }

  return parts.join(' · ')
}

export default function PostCard({ post, lang: langProp, onChanged }) {
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()
  const { lang: settingsLang } = useSettings()
  const lang = langProp || settingsLang

  const [menuOpen,       setMenuOpen]       = useState(false)
  const [flagOpen,       setFlagOpen]       = useState(false)
  const [expanded,       setExpanded]       = useState(false)
  const [sheetOpen,      setSheetOpen]      = useState(false)
  const [suggCount,      setSuggCount]      = useState(post.suggestion_count ?? 0)
  const [bestId,         setBestId]         = useState(post.best_suggestion_id ?? null)

  // Measure whether the paragraph is actually cut by line-clamp-5.
  // Re-checks on resize and when lang changes (Nepali text may render taller).
  const [textRef, isClamped] = useTextClamp([lang])

  const showMenu = isLoggedIn && !post.is_mine

  const openSheet = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setSheetOpen(true)
  }

  const handleCardClick = (e) => {
    if (e.target.closest('button, a')) return
    navigate(`/posts/${post.id}`)
  }

  const handleMenuToggle = (e) => {
    e.stopPropagation()
    setMenuOpen(v => !v)
  }

  const handleFlagOpen = (e) => {
    e.stopPropagation()
    setMenuOpen(false)
    setFlagOpen(true)
  }

  const handleShare = async (e) => {
    e.stopPropagation()
    const url = `${window.location.origin}/posts/${post.id}`
    const title = post.text ? post.text.slice(0, 60) : 'Tole Sathi Post'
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

  const photos = Array.isArray(post.photo_urls) ? post.photo_urls.filter(Boolean) : []
  const topicLabel = post.topic && TOPIC_KEYS[post.topic]
    ? t(TOPIC_KEYS[post.topic], lang)
    : null

  // Text size rules:
  // - No photo AND ≤100 chars → 22px (text-[22px])
  // - Everything else → 15px (text-[15px])
  const isShortNoPhoto = !photos.length && (post.text || '').length <= 100
  const textSizeClass  = isShortNoPhoto ? 'text-[22px] leading-snug' : 'text-[15px] leading-relaxed'

  // Short-no-photo text is never clamped. For everything else the hook
  // measures the actual rendered paragraph height.
  const showSeeMore = !isShortNoPhoto && isClamped && !expanded

  return (
    <>
      <div
        className={[
          'bg-sadak-card cursor-pointer overflow-hidden',
          // Mobile: full-width, no rounding, only top + bottom border, 0 horizontal margin
          'border-t border-b border-sadak-border',
          // md+: rounded bordered card
          'md:rounded-2xl md:border md:shadow-sm md:hover:shadow-md md:transition-shadow',
        ].join(' ')}
        onClick={handleCardClick}
        role="article"
      >
        {/* ── Padded content above photos ── */}
        <div className="px-4 pt-4">

          {/* Header */}
          <div className="flex items-start gap-3 mb-1">
            {/* 40px avatar */}
            <AuthorLink publicId={post.author?.public_id} stopCardClick>
              <Avatar
                url={post.author?.avatar_url}
                initials={post.author?.avatar_initials || '?'}
                size={40}
                tabIndex={-1}
                aria-hidden
              />
            </AuthorLink>

            <div className="flex-1 min-w-0">
              {/* Bold 15px name */}
              <AuthorLink
                publicId={post.author?.public_id}
                stopCardClick
                className="font-bold text-[15px] text-sadak-text block leading-tight"
              >
                {post.author?.name || t('aCitizen', lang)}
              </AuthorLink>
              {/* One meta line, may wrap to 2 lines */}
              <p className="text-xs text-sadak-muted mt-0.5">
                {postMeta(post, lang)}
              </p>
            </div>

            {/* Right column: sm+ badges + menu; all sizes keep menu */}
            <div className="flex items-start shrink-0">
              {/* Badges — inline on sm+ */}
              {(topicLabel || post.is_solved) && (
                <div className="hidden sm:flex items-start gap-1 flex-wrap justify-end mr-1">
                  {topicLabel && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-sadak-tint text-sadak-muted border border-sadak-border">
                      {topicLabel}
                    </span>
                  )}
                  {post.is_solved && (
                    <span
                      className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: 'var(--color-status-fixed-bg, #F0FDF4)',
                        color: 'var(--color-status-fixed, #15803D)',
                      }}
                    >
                      <Check size={12} />
                      {t('postSolved', lang)}
                    </span>
                  )}
                </div>
              )}
              {/* Three-dot menu */}
              {showMenu && (
                <div className="relative">
                  <button
                    onClick={handleMenuToggle}
                    className="rounded-full hover:bg-sadak-tint transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                    aria-label="More options"
                  >
                    <MoreVertical size={18} className="text-sadak-muted" />
                  </button>
                  {menuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={(e) => { e.stopPropagation(); setMenuOpen(false) }}
                        aria-hidden="true"
                      />
                      <div className="absolute right-0 top-10 z-20 bg-sadak-card border border-sadak-border rounded-xl shadow-md py-1 min-w-[180px]">
                        <button
                          onClick={handleFlagOpen}
                          className="flex items-center gap-2 w-full px-4 py-3 text-sm text-sadak-text hover:bg-sadak-tint transition-colors min-h-[44px]"
                        >
                          <Flag size={15} className="text-sadak-muted" />
                          {t('flag_menu_item', lang)}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Badges row — mobile only, below header */}
          {(topicLabel || post.is_solved) && (
            <div className="flex sm:hidden flex-wrap gap-1 mb-2">
              {topicLabel && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-sadak-tint text-sadak-muted border border-sadak-border">
                  {topicLabel}
                </span>
              )}
              {post.is_solved && (
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full"
                  style={{
                    background: 'var(--color-status-fixed-bg, #F0FDF4)',
                    color: 'var(--color-status-fixed, #15803D)',
                  }}
                >
                  <Check size={12} />
                  {t('postSolved', lang)}
                </span>
              )}
            </div>
          )}

          {/* Hidden notice */}
          {post.is_hidden && (
            <div
              className="mb-2 text-xs px-3 py-2 rounded-xl"
              style={{
                background: 'var(--color-status-open-bg, #FBEAE9)',
                color: 'var(--color-status-open, #B42318)',
              }}
            >
              {t('postHiddenNotice', lang)}
            </div>
          )}

          {/* Text */}
          {post.text && (
            <div className="mb-3">
              <p
                ref={textRef}
                className={[
                  textSizeClass,
                  'text-sadak-text whitespace-pre-line',
                  !isShortNoPhoto && !expanded ? 'line-clamp-5' : '',
                ].join(' ')}
              >
                {post.text}
              </p>
              {/* "See more" only when the clamp is actually cutting text */}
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

        {/* ── Photos — edge to edge ── */}
        {photos.length > 0 && (
          <PostPhotos
            urls={photos.map(getPhotoUrl)}
            alt="Post photo"
          />
        )}

        {/* ── Padded content below photos ── */}
        <div className="px-4 pt-3 pb-3">

          {/* Counts line */}
          <div className="flex items-center justify-between mb-2">
            <button
              onClick={openSheet}
              className="text-xs text-sadak-muted hover:text-sadak-brand hover:underline transition-colors min-h-[36px] text-left"
            >
              {suggCount === 1
                ? t('suggestionCountOne', lang).replace('{n}', suggCount)
                : t('suggestionCount', lang).replace('{n}', suggCount)}
            </button>
          </div>

          {/* Divider */}
          <div className="border-t border-sadak-border mb-1" />

          {/* Button row: Suggest | Share */}
          <div className="flex items-stretch">
            <button
              onClick={openSheet}
              className="flex-1 flex items-center justify-center gap-2 py-2 text-[15px] font-medium text-sadak-muted hover:bg-sadak-tint hover:text-sadak-brand rounded-xl transition-colors min-h-[44px]"
            >
              <Lightbulb size={18} />
              <span>{t('suggestButton', lang)}</span>
            </button>
            <button
              onClick={handleShare}
              className="flex-1 flex items-center justify-center gap-2 py-2 text-[15px] font-medium text-sadak-muted hover:bg-sadak-tint hover:text-sadak-brand rounded-xl transition-colors min-h-[44px]"
            >
              <Share2 size={18} />
              <span>{t('sharePost', lang)}</span>
            </button>
          </div>

          {/* Top/Best/Latest suggestion — Facebook comment style */}
          {post.top_suggestion && (
            <div
              className="mt-3 flex items-start gap-2 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={openSheet}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openSheet(e) }}
              aria-label={t('suggestionsHeading')}
            >
              {/* 32px avatar */}
              <AuthorLink publicId={post.top_suggestion.author_public_id} stopCardClick className="shrink-0 mt-0.5">
                <Avatar
                  url={post.top_suggestion.author_avatar_url}
                  initials={
                    (post.top_suggestion.author_name || '?')
                      .trim()
                      .split(' ')
                      .filter(Boolean)
                      .reduce((acc, w, i, arr) => {
                        if (i === 0 || i === arr.length - 1) return acc + w[0].toUpperCase()
                        return acc
                      }, '') || '?'
                  }
                  size={32}
                  tabIndex={-1}
                  aria-hidden
                />
              </AuthorLink>

              <div className="flex-1 min-w-0">
                {/* Grey rounded bubble */}
                <div className="bg-sadak-tint rounded-2xl px-3 py-2">
                  <AuthorLink
                    publicId={post.top_suggestion.author_public_id}
                    stopCardClick
                    className="font-semibold text-[13px] text-sadak-text block leading-tight mb-0.5"
                  >
                    {post.top_suggestion.author_name || t('aCitizen', lang)}
                  </AuthorLink>
                  <p className="text-[13px] text-sadak-text line-clamp-3 leading-relaxed">
                    {post.top_suggestion.text}
                  </p>
                </div>
                {/* Label line under bubble */}
                <p className="text-xs text-sadak-muted mt-1 px-1">
                  {post.top_suggestion.is_best ? (
                    <span className="font-semibold text-sadak-brand">{t('bestSuggestion', lang)}</span>
                  ) : post.top_suggestion.is_latest ? (
                    <span className="font-semibold">{t('latestSuggestion', lang)}</span>
                  ) : (
                    <span className="font-semibold">{t('topSuggestion', lang)}</span>
                  )}
                  {!post.top_suggestion.is_latest && (
                    <> · {post.top_suggestion.helpful_count} {t('suggestionHelpful', lang)}</>
                  )}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <FlagSheet
        open={flagOpen}
        onClose={() => setFlagOpen(false)}
        targetType="post"
        targetId={post.id}
        onDone={onChanged}
      />

      <SuggestionsSheet
        open={sheetOpen}
        postId={post.id}
        bestId={bestId}
        onClose={() => setSheetOpen(false)}
        onCountChange={(count) => setSuggCount(count)}
      />
    </>
  )
}
