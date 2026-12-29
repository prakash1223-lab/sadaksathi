import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  MoreVertical,
  Flag,
  Check,
  CheckCircle,
  ThumbsUp,
  MessageSquare,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { t } from '../../i18n'
import { wardLabel } from '../../utils/wards'
import { getPhotoUrl } from '../../utils/photo'
import { timeAgo } from '../../utils/time'
import FlagSheet from '../FlagSheet'
import Avatar from '../Avatar'
import AuthorLink from '../AuthorLink'

const TOPIC_KEYS = {
  water:       'topicWater',
  garbage:     'topicGarbage',
  roads:       'topicRoads',
  electricity: 'topicElectricity',
  noise:       'topicNoise',
  safety:      'topicSafety',
  other:       'topicOther',
}

export default function PostCard({ post, lang: langProp, onChanged }) {
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()
  const { lang: settingsLang } = useSettings()
  const lang = langProp || settingsLang

  const [menuOpen, setMenuOpen]   = useState(false)
  const [flagOpen, setFlagOpen]   = useState(false)

  const showMenu = isLoggedIn && !post.is_mine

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

  const photos = Array.isArray(post.photo_urls) ? post.photo_urls.filter(Boolean) : []
  const topicLabel = post.topic && TOPIC_KEYS[post.topic]
    ? t(TOPIC_KEYS[post.topic], lang)
    : null

  return (
    <>
      <div
        className="bg-sadak-card rounded-2xl border border-sadak-border shadow-sm p-4 mb-3 cursor-pointer hover:shadow-md transition-shadow"
        onClick={handleCardClick}
        role="article"
      >
        {/* Header */}
        <div className="flex items-start gap-3 mb-3">
          <AuthorLink publicId={post.author?.public_id} stopCardClick>
            <Avatar url={post.author?.avatar_url} initials={post.author?.avatar_initials || '?'} size={40} tabIndex={-1} aria-hidden />
          </AuthorLink>

          <div className="flex-1 min-w-0">
            <AuthorLink
              publicId={post.author?.public_id}
              stopCardClick
              className="font-semibold text-sm text-sadak-text truncate block"
            >
              {post.author?.name || t('aCitizen', lang)}
            </AuthorLink>
            <span className="text-xs text-sadak-muted">
              {timeAgo(post.created_at, lang)}
              {post.area_name ? ` · ${post.area_name}` : ''}
              {post.municipality
                ? ` · ${wardLabel(post.municipality, post.ward ?? null, lang)}`
                : ''}
            </span>
          </div>

          {showMenu && (
            <div className="relative shrink-0">
              <button
                onClick={handleMenuToggle}
                className="p-2 rounded-full hover:bg-sadak-tint transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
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

        {/* Solved chip */}
        {post.is_solved && (
          <div className="mb-2">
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
          </div>
        )}

        {/* Hidden notice */}
        {post.is_hidden && (
          <div
            className="mb-2 text-xs px-3 py-2 rounded-xl"
            style={{
              background: 'var(--color-status-open-bg, #FDE7E5)',
              color: 'var(--color-status-open, #B42318)',
            }}
          >
            {t('postHiddenNotice', lang)}
          </div>
        )}

        {/* Text */}
        {post.text && (
          <p className="text-sm text-sadak-text mb-3 leading-relaxed whitespace-pre-line">
            {post.text}
          </p>
        )}

        {/* Photos */}
        {photos.length === 1 && (
          <div className="rounded-xl overflow-hidden mb-3 bg-sadak-tint">
            <img
              src={getPhotoUrl(photos[0])}
              alt="Post photo"
              className="w-full max-h-[260px] object-cover"
              loading="lazy"
              onError={(e) => { e.currentTarget.parentElement.style.display = 'none' }}
            />
          </div>
        )}
        {photos.length >= 2 && (
          <div className={`grid gap-2 mb-3 ${photos.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {photos.slice(0, 3).map((url, i) => (
              <div key={i} className="rounded-xl overflow-hidden bg-sadak-tint aspect-square">
                <img
                  src={getPhotoUrl(url)}
                  alt={`Post photo ${i + 1}`}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  onError={(e) => { e.currentTarget.parentElement.style.display = 'none' }}
                />
              </div>
            ))}
          </div>
        )}

        {/* Topic chip */}
        {topicLabel && (
          <div className="mb-3">
            <span className="inline-block px-2.5 py-1 rounded-full text-xs font-medium bg-sadak-tint text-sadak-brand border border-sadak-border">
              {topicLabel}
            </span>
          </div>
        )}

        {/* Top suggestion block */}
        {post.top_suggestion ? (
          <div className="bg-sadak-tint rounded-xl p-3 mb-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              {post.top_suggestion.is_best ? (
                <>
                  <CheckCircle size={14} className="text-sadak-brand shrink-0" />
                  <span className="text-xs font-semibold text-sadak-brand">
                    {t('bestSuggestion', lang)}
                  </span>
                </>
              ) : post.top_suggestion.is_latest ? (
                <>
                  <MessageSquare size={14} className="text-sadak-muted shrink-0" />
                  <span className="text-xs font-semibold text-sadak-muted">
                    {t('latestSuggestion', lang)}
                  </span>
                </>
              ) : (
                <>
                  <ThumbsUp size={14} className="text-sadak-muted shrink-0" />
                  <span className="text-xs font-semibold text-sadak-muted">
                    {t('topSuggestion', lang)}
                  </span>
                </>
              )}
            </div>
            <p className="text-sm text-sadak-text line-clamp-3 mb-1.5">
              {post.top_suggestion.text}
            </p>
            <p className="text-xs text-sadak-muted">
              <AuthorLink
                publicId={post.top_suggestion.author_public_id}
                stopCardClick
                className="text-xs text-sadak-muted"
              >
                {post.top_suggestion.author_name}
              </AuthorLink>
              {!post.top_suggestion.is_latest && (
                <>
                  {' · '}
                  {t('suggestionHelpful', lang)}
                  {' · '}
                  {post.top_suggestion.helpful_count}
                </>
              )}
            </p>
          </div>
        ) : post.suggestion_count === 0 ? (
          <div className="border border-dashed border-sadak-border rounded-xl px-3 py-3 mb-3 text-center">
            <p className="text-xs text-sadak-muted">{t('noSuggestionsYet', lang)}</p>
          </div>
        ) : null}

        {/* Footer */}
        <div className="flex items-center gap-3 pt-3 border-t border-sadak-border">
          <Link
            to={`/posts/${post.id}`}
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1.5 text-xs text-sadak-muted hover:text-sadak-brand transition-colors font-medium min-h-[44px]"
          >
            <MessageSquare size={15} />
            <span>
              {(post.suggestion_count === 1
                ? t('suggestionCountOne', lang)
                : t('suggestionCount', lang)
              ).replace('{n}', post.suggestion_count)}
            </span>
          </Link>

          <Link
            to={`/posts/${post.id}`}
            onClick={(e) => e.stopPropagation()}
            className="ml-auto flex items-center justify-center px-4 py-2.5 rounded-xl bg-sadak-text text-sadak-bg text-sm font-semibold min-h-[44px] hover:opacity-85 transition-opacity"
          >
            {t('suggestButton', lang)}
          </Link>
        </div>
      </div>

      <FlagSheet
        open={flagOpen}
        onClose={() => setFlagOpen(false)}
        targetType="post"
        targetId={post.id}
        onDone={onChanged}
      />
    </>
  )
}
