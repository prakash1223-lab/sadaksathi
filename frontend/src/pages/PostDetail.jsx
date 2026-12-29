import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ChevronLeft, MoreVertical, CheckCircle, X, ChevronRight,
  ThumbsUp, Send, AlertTriangle, Award, Loader2, CornerDownRight, Check,
} from 'lucide-react'
import TopBar from '../components/TopBar'
import FlagSheet from '../components/FlagSheet'
import Avatar from '../components/Avatar'
import AuthorLink from '../components/AuthorLink'
import {
  getPost, getSuggestions, addSuggestion, deleteSuggestion,
  deletePost, voteHelpful, unvoteHelpful, setBestSuggestion,
  setPostSolved,
} from '../api/posts'
import { getPhotoUrl } from '../utils/photo'
import { timeAgo } from '../utils/time'
import { showGlobalToast } from '../utils/toast'
import { wardLabel } from '../utils/wards'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { t as tr } from '../i18n'

const TOPIC_KEYS = {
  water:       'topicWater',
  garbage:     'topicGarbage',
  roads:       'topicRoads',
  electricity: 'topicElectricity',
  noise:       'topicNoise',
  safety:      'topicSafety',
  other:       'topicOther',
}

function initials(s = '') {
  if (!s) return '?'
  const parts = s.trim().split(' ')
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : s.slice(0, 2).toUpperCase()
}

// ── Photo overlay ─────────────────────────────────────────────────────────────
function PhotoOverlay({ photos, index, onClose }) {
  const [current, setCurrent] = useState(index)

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') setCurrent(p => Math.max(0, p - 1))
      if (e.key === 'ArrowRight') setCurrent(p => Math.min(photos.length - 1, p + 1))
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [photos.length, onClose])

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        aria-label="Close"
        className="absolute top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/80 hover:text-white rounded-lg focus:outline-none"
      >
        <X size={24} />
      </button>
      {current > 0 && (
        <button
          onClick={e => { e.stopPropagation(); setCurrent(p => p - 1) }}
          aria-label="Previous"
          className="absolute left-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/80 hover:text-white rounded-lg focus:outline-none"
        >
          <ChevronLeft size={28} />
        </button>
      )}
      {current < photos.length - 1 && (
        <button
          onClick={e => { e.stopPropagation(); setCurrent(p => p + 1) }}
          aria-label="Next"
          className="absolute right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/80 hover:text-white rounded-lg focus:outline-none"
        >
          <ChevronRight size={28} />
        </button>
      )}
      <img
        src={getPhotoUrl(photos[current])}
        alt={`Photo ${current + 1} of ${photos.length}`}
        className="max-w-full max-h-full object-contain px-16"
        onClick={e => e.stopPropagation()}
      />
      {photos.length > 1 && (
        <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/60 text-sm">
          {current + 1} / {photos.length}
        </span>
      )}
    </div>
  )
}

// ── Dots menu ─────────────────────────────────────────────────────────────────
function DotsMenu({ children }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        aria-label="More options"
        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-sadak-muted hover:text-sadak-ink transition-colors rounded-lg focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
      >
        <MoreVertical size={20} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-50 bg-sadak-card border border-sadak-border rounded-xl shadow-lg min-w-[180px] py-1">
            {typeof children === 'function' ? children(() => setOpen(false)) : children}
          </div>
        </>
      )}
    </div>
  )
}

function MenuItem({ onClick, children, destructive = false }) {
  return (
    <button
      onClick={onClick}
      style={destructive ? { color: 'var(--color-status-open)' } : undefined}
      className={[
        'w-full flex items-center gap-2 px-4 py-3 text-sm hover:bg-sadak-tint transition-colors min-h-[44px] text-left',
        destructive ? '' : 'text-sadak-ink',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

export default function PostDetail() {
  const { id }     = useParams()
  const navigate   = useNavigate()
  const { user }   = useAuth()
  const { lang }   = useSettings()
  const t = (key) => tr(key, lang)

  const [post,           setPost]           = useState(null)
  const [suggestions,    setSuggestions]    = useState([])
  const [sort,           setSort]           = useState('helpful')
  const [loading,        setLoading]        = useState(true)
  const [error,          setError]          = useState(null) // null | '404' | 'network'
  const [photoOverlay,   setPhotoOverlay]   = useState(null) // index or null

  // FlagSheet state
  const [flagOpen,       setFlagOpen]       = useState(false)
  const [flagTarget,     setFlagTarget]     = useState({ type: '', id: null })

  // Reply box
  const [replyText,      setReplyText]      = useState('')
  const [sendingReply,   setSendingReply]   = useState(false)
  // replyingTo: { id, name } when replying to a suggestion, null for a new suggestion
  const [replyingTo,     setReplyingTo]     = useState(null)
  const textareaRef = useRef(null)

  // Auto-resize textarea: min 48px, max 120px
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '48px'
    const scrollH = el.scrollHeight
    el.style.height = Math.min(Math.max(scrollH, 48), 120) + 'px'
  }, [replyText])

  // Suggestion submitting trackers (by id)
  const [votingIds,      setVotingIds]      = useState({})
  const [bestingIds,     setBestingIds]     = useState({})

  // ── Load ──────────────────────────────────────────────────────────────────
  const load = useCallback(async (currentSort = sort) => {
    setLoading(true)
    setError(null)
    try {
      const [postRes, suggRes] = await Promise.all([
        getPost(id),
        getSuggestions(id, { sort: currentSort }),
      ])
      setPost(postRes.data)
      setSuggestions(suggRes.data)
    } catch (err) {
      if (err.response?.status === 404) {
        setError('404')
      } else {
        setError('network')
      }
    } finally {
      setLoading(false)
    }
  }, [id, sort])

  useEffect(() => { load() }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadSuggestions = useCallback(async (currentSort) => {
    try {
      const res = await getSuggestions(id, { sort: currentSort })
      setSuggestions(res.data)
    } catch {}
  }, [id])

  // ── Back ──────────────────────────────────────────────────────────────────
  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1)
    } else {
      navigate('/explore')
    }
  }

  // ── Sort change ───────────────────────────────────────────────────────────
  const handleSortChange = async (newSort) => {
    setSort(newSort)
    await loadSuggestions(newSort)
  }

  // ── Delete post ───────────────────────────────────────────────────────────
  const handleDeletePost = async () => {
    if (!window.confirm(t('deletePostConfirm'))) return
    try {
      await deletePost(id)
      showGlobalToast(t('postDeleted'), 'success')
      navigate('/explore')
    } catch {
      showGlobalToast(t('couldNotPost'), 'error')
    }
  }

  // ── Mark solved ───────────────────────────────────────────────────────────
  const handleToggleSolved = async () => {
    try {
      const res = await setPostSolved(id, { solved: !post.is_solved })
      setPost(p => ({ ...p, is_solved: res.data.is_solved }))
    } catch {
      showGlobalToast(t('couldNotPost'), 'error')
    }
  }

  // ── Helpful vote ──────────────────────────────────────────────────────────
  const handleHelpful = async (sugg) => {
    if (!user) { navigate('/login'); return }
    if (sugg.is_mine) return
    if (votingIds[sugg.id]) return

    // Optimistic update
    setSuggestions(prev => prev.map(s =>
      s.id === sugg.id
        ? { ...s, i_voted: !s.i_voted, helpful_count: s.helpful_count + (s.i_voted ? -1 : 1) }
        : s
    ))

    setVotingIds(v => ({ ...v, [sugg.id]: true }))
    try {
      if (sugg.i_voted) {
        await unvoteHelpful(sugg.id)
      } else {
        await voteHelpful(sugg.id)
      }
    } catch (err) {
      const status = err.response?.status
      // Roll back
      setSuggestions(prev => prev.map(s =>
        s.id === sugg.id
          ? { ...s, i_voted: sugg.i_voted, helpful_count: sugg.helpful_count }
          : s
      ))
      if (status === 409 || status === 404) {
        await loadSuggestions(sort)
      }
    } finally {
      setVotingIds(v => { const n = { ...v }; delete n[sugg.id]; return n })
    }
  }

  // ── Delete suggestion ─────────────────────────────────────────────────────
  const handleDeleteSuggestion = async (sugg) => {
    if (!window.confirm(t('deleteSuggestionConfirm'))) return
    try {
      await deleteSuggestion(sugg.id)
      setSuggestions(prev => prev.filter(s => s.id !== sugg.id))
      setPost(p => ({
        ...p,
        suggestion_count: Math.max(0, (p.suggestion_count || 0) - 1),
        best_suggestion_id: p.best_suggestion_id === sugg.id ? null : p.best_suggestion_id,
      }))
      showGlobalToast(t('suggestionDeleted'), 'success')
    } catch {
      showGlobalToast(t('couldNotSend'), 'error')
    }
  }

  // ── Mark best / remove best ───────────────────────────────────────────────
  const handleSetBest = async (suggId) => {
    if (bestingIds[suggId]) return
    setBestingIds(v => ({ ...v, [suggId]: true }))
    try {
      const res = await setBestSuggestion(id, { suggestion_id: suggId })
      setPost(p => ({ ...p, best_suggestion_id: res.data.best_suggestion_id }))
      await loadSuggestions(sort)
    } catch {
      showGlobalToast(t('couldNotPost'), 'error')
    } finally {
      setBestingIds(v => { const n = { ...v }; delete n[suggId]; return n })
    }
  }

  const handleRemoveBest = async () => {
    try {
      const res = await setBestSuggestion(id, { suggestion_id: null })
      setPost(p => ({ ...p, best_suggestion_id: res.data.best_suggestion_id }))
      await loadSuggestions(sort)
    } catch {
      showGlobalToast(t('couldNotPost'), 'error')
    }
  }

  // ── Send suggestion / reply ───────────────────────────────────────────────
  const handleSendSuggestion = async () => {
    if (!replyText.trim() || sendingReply) return
    setSendingReply(true)
    try {
      const body = replyingTo
        ? { text: replyText.trim(), parent_id: replyingTo.id }
        : { text: replyText.trim() }
      const res = await addSuggestion(id, body)
      if (replyingTo) {
        // Reply: reload suggestions to get updated reply lists; do NOT touch suggestion_count
        setReplyText('')
        setReplyingTo(null)
        await loadSuggestions(sort)
      } else {
        // Top-level suggestion
        setSuggestions(prev => [res.data, ...prev])
        setPost(p => ({ ...p, suggestion_count: (p.suggestion_count || 0) + 1 }))
        setReplyText('')
      }
    } catch (err) {
      const status = err.response?.status
      if (status === 400) {
        showGlobalToast(err.response?.data?.detail || err.response?.data?.message || t('couldNotSend'), 'error')
      } else if (status === 404) {
        if (replyingTo) {
          // Parent suggestion gone or hidden
          showGlobalToast(t('couldNotSend'), 'error')
          setReplyingTo(null)
        } else {
          showGlobalToast(t('postGone'), 'error')
          navigate('/explore')
        }
      } else {
        showGlobalToast(t('couldNotSend'), 'error')
      }
    } finally {
      setSendingReply(false)
    }
  }

  // ── Loading / error states ────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-sadak-bg">
        <TopBar />
        <div className="flex items-center justify-center py-20">
          <span className="text-sadak-muted text-sm">{t('loading')}</span>
        </div>
      </div>
    )
  }

  if (error === '404' || (post && post.is_hidden && !post.is_mine && !user?.is_admin)) {
    return (
      <div className="min-h-screen bg-sadak-bg">
        <TopBar />
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
          <p className="text-sadak-ink font-semibold mb-3">{t('postNotAvailable')}</p>
          <Link to="/explore" className="text-sadak-brand text-sm hover:underline">{t('navExplore')}</Link>
        </div>
      </div>
    )
  }

  if (error === 'network') {
    return (
      <div className="min-h-screen bg-sadak-bg">
        <TopBar />
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
          <p className="text-sadak-ink font-semibold mb-3">{t('connectionError')}</p>
          <button
            onClick={() => load()}
            className="bg-sadak-brand text-white font-semibold px-5 py-2.5 rounded-xl text-sm min-h-[44px]"
          >
            {t('retry')}
          </button>
        </div>
      </div>
    )
  }

  if (!post) return null

  // ── Derived values ────────────────────────────────────────────────────────
  const photos = (post.photo_urls || []).filter(Boolean)

  // Visible suggestions: hide is_hidden unless owner or admin
  const visibleSuggestions = suggestions.filter(s =>
    !s.is_hidden || s.is_mine || user?.is_admin
  )

  const bestSugg = post.best_suggestion_id
    ? suggestions.find(s => s.id === post.best_suggestion_id)
    : null

  const listSuggestions = visibleSuggestions.filter(s => s.id !== post.best_suggestion_id)

  const visibleCount = visibleSuggestions.length

  return (
    <div className="min-h-screen bg-sadak-bg">
      {/* Photo overlay */}
      {photoOverlay !== null && photos.length > 0 && (
        <PhotoOverlay
          photos={photos}
          index={photoOverlay}
          onClose={() => setPhotoOverlay(null)}
        />
      )}

      {/* Flag sheet */}
      <FlagSheet
        open={flagOpen}
        onClose={() => setFlagOpen(false)}
        targetType={flagTarget.type}
        targetId={flagTarget.id}
      />

      {/* Top bar — hidden on phone since page has its own header */}
      <div className="hidden md:contents">
        <TopBar />
      </div>

      {/* Mobile sticky header */}
      <div className="md:hidden sticky top-0 z-30 bg-sadak-card border-b border-sadak-border">
        <div className="flex items-center h-12 px-4 gap-2">
          <button
            onClick={handleBack}
            aria-label={t('back')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-sadak-muted hover:text-sadak-ink transition-colors rounded-lg focus:outline-none"
          >
            <ChevronLeft size={20} />
          </button>
          <span className="flex-1 text-sm font-semibold text-sadak-ink truncate">{t('postPageTitle')}</span>
          {user && (
            <DotsMenu>
              {(close) => (
                <>
                  {!post.is_mine && (
                    <MenuItem onClick={() => { close(); setFlagTarget({ type: 'post', id: post.id }); setFlagOpen(true) }}>
                      {t('flag_menu_item')}
                    </MenuItem>
                  )}
                  {post.is_mine && (
                    <MenuItem destructive onClick={async () => { close(); await handleDeletePost() }}>
                      {t('deletePost')}
                    </MenuItem>
                  )}
                </>
              )}
            </DotsMenu>
          )}
        </div>
      </div>

      {/* ── Scrollable content ── */}
      <div
        className="max-w-2xl mx-auto px-4 py-5 space-y-4"
        style={{ paddingBottom: replyingTo
          ? 'calc(300px + env(safe-area-inset-bottom, 0px))'
          : 'calc(170px + env(safe-area-inset-bottom, 0px))' }}
      >

        {/* ── Post card ── */}
        <div className="bg-sadak-card border border-sadak-border rounded-[20px] overflow-hidden">
          <div className="p-4" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

            {/* Author row with topic chip at top right */}
            <div className="flex items-center gap-2.5">
              <AuthorLink publicId={post.author?.public_id}>
                <Avatar
                  url={post.author?.avatar_url}
                  initials={initials(post.author?.avatar_initials || post.author?.name)}
                  size={40}
                  tabIndex={-1}
                  aria-hidden
                />
              </AuthorLink>
              <div className="min-w-0 flex-1">
                <AuthorLink
                  publicId={post.author?.public_id}
                  className="text-[15px] font-bold leading-tight truncate block text-sadak-ink"
                >
                  {post.author?.name}
                </AuthorLink>
                <p className="text-sadak-muted mt-0.5" style={{ fontSize: '12px' }}>
                  {timeAgo(post.created_at, lang)} · {post.area_name}
                  {post.municipality
                    ? ` · ${wardLabel(post.municipality, post.ward ?? null, lang)}`
                    : ''}
                </p>
              </div>
              {/* Topic chip — top right of author row */}
              {post.topic && TOPIC_KEYS[post.topic] && (
                <span
                  className="shrink-0 rounded-full bg-sadak-tint text-sadak-brand dark:text-sadak-accent px-3 py-0.5"
                  style={{ fontSize: '12px', fontWeight: 700 }}
                >
                  {t(TOPIC_KEYS[post.topic])}
                </span>
              )}
              {/* Desktop 3-dots on post card */}
              {user && (
                <div className="hidden md:block shrink-0">
                  <DotsMenu>
                    {(close) => (
                      <>
                        {!post.is_mine && (
                          <MenuItem onClick={() => { close(); setFlagTarget({ type: 'post', id: post.id }); setFlagOpen(true) }}>
                            {t('flag_menu_item')}
                          </MenuItem>
                        )}
                        {post.is_mine && (
                          <MenuItem destructive onClick={async () => { close(); await handleDeletePost() }}>
                            {t('deletePost')}
                          </MenuItem>
                        )}
                      </>
                    )}
                  </DotsMenu>
                </div>
              )}
            </div>

            {/* Solved chip */}
            {post.is_solved && (
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border self-start"
                style={{
                  background: 'var(--color-status-fixed-bg, #F0FDF4)',
                  color: 'var(--color-status-fixed, #15803D)',
                  borderColor: 'var(--color-status-fixed, #15803D)',
                }}
              >
                <CheckCircle size={13} />
                {t('postSolved')}
              </div>
            )}

            {/* Hidden notice */}
            {post.is_hidden && (post.is_mine || user?.is_admin) && (
              <div
                className="px-3 py-2 rounded-xl text-xs font-medium border"
                style={{
                  background: 'var(--color-status-open-bg)',
                  color: 'var(--color-status-open)',
                  borderColor: 'var(--color-status-open)',
                }}
              >
                {t('postHiddenNotice')}
              </div>
            )}

            {/* Post text */}
            <p
              className="text-sadak-ink break-words min-w-0"
              style={{ fontSize: '16px', lineHeight: '1.6', whiteSpace: 'pre-line' }}
            >
              {post.text}
            </p>

            {/* Photos */}
            {photos.length === 1 && (
              <img
                src={getPhotoUrl(photos[0])}
                alt="Post photo"
                className="w-full rounded-xl object-cover max-h-80 cursor-pointer"
                onClick={() => setPhotoOverlay(0)}
              />
            )}
            {photos.length >= 2 && (
              <div className="grid grid-cols-2 gap-1.5">
                {photos.map((url, i) => (
                  <img
                    key={i}
                    src={getPhotoUrl(url)}
                    alt={`Post photo ${i + 1}`}
                    className="w-full rounded-xl object-cover h-40 cursor-pointer"
                    onClick={() => setPhotoOverlay(i)}
                  />
                ))}
              </div>
            )}

            {/* Owner button — inside the post card at the bottom */}
            {post.is_mine && (
              <div className="space-y-1.5 pt-1">
                <button
                  onClick={handleToggleSolved}
                  className="w-full flex items-center justify-center gap-2 font-bold rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 border"
                  style={{
                    minHeight: '48px',
                    background: 'var(--color-status-fixed-bg, #F0FDF4)',
                    color: 'var(--color-status-fixed, #15803D)',
                    borderColor: 'var(--color-status-fixed, #15803D)',
                  }}
                >
                  <Check size={16} />
                  {post.is_solved ? t('markAsNotSolved') : t('markAsSolved')}
                </button>
                <p className="text-sadak-muted text-center" style={{ fontSize: '12px' }}>
                  {t('onlyYouNote')}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Suggestions section */}
        <div className="space-y-3">

          {/* Heading + count, then sort buttons on own row */}
          <div className="space-y-2">
            <h2 className="text-sadak-ink" style={{ fontSize: '18px', fontWeight: 800 }}>
              {t('suggestionsHeading')}{' '}
              <span className="text-sadak-muted" style={{ fontWeight: 400 }}>
                {visibleCount}
              </span>
            </h2>
            <div className="flex gap-2">
              {[
                { key: 'helpful', label: t('mostHelpful') },
                { key: 'newest',  label: t('newest') },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => handleSortChange(key)}
                  className={[
                    'px-[18px] rounded-full font-semibold border transition-all',
                    sort === key
                      ? 'bg-[#111111] text-white dark:bg-[#F3F1ED] dark:text-[#121110] border-transparent'
                      : 'bg-sadak-card border-sadak-border text-sadak-ink hover:border-sadak-brand hover:text-sadak-brand',
                  ].join(' ')}
                  style={{ minHeight: '40px' }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Best suggestion card */}
          {bestSugg && (
            <SuggestionRow
              sugg={bestSugg}
              post={post}
              user={user}
              t={t}
              isBest
              onHelpful={() => handleHelpful(bestSugg)}
              onDeleteSugg={() => handleDeleteSuggestion(bestSugg)}
              onFlag={() => { setFlagTarget({ type: 'suggestion', id: bestSugg.id }); setFlagOpen(true) }}
              onMarkBest={null}
              onRemoveBest={post.is_mine ? handleRemoveBest : null}
              votingIds={votingIds}
              bestingIds={bestingIds}
              replyingTo={replyingTo}
              onReply={(sugg) => {
                if (!user) { navigate('/login'); return }
                if (replyingTo?.id === sugg.id) {
                  setReplyingTo(null)
                } else {
                  setReplyingTo({ id: sugg.id, name: sugg.author?.name || '' })
                  setTimeout(() => textareaRef.current?.focus(), 50)
                }
              }}
              onDeleteReply={async (reply) => {
                if (!window.confirm(t('deleteReply') + '?')) return
                try {
                  await deleteSuggestion(reply.id)
                  await loadSuggestions(sort)
                } catch {
                  showGlobalToast(t('couldNotSend'), 'error')
                }
              }}
              onFlagReply={(reply) => { setFlagTarget({ type: 'suggestion', id: reply.id }); setFlagOpen(true) }}
              navigate={navigate}
              lang={lang}
            />
          )}

          {/* Empty state */}
          {visibleCount === 0 && (
            <p className="text-sm text-sadak-muted text-center py-6">{t('noSuggestionsYet')}</p>
          )}

          {/* Regular suggestions — ONE shared card */}
          {listSuggestions.length > 0 && (
            <div className="bg-sadak-card border border-sadak-border rounded-[20px] overflow-hidden">
              {listSuggestions.map((sugg, idx) => (
                <div key={sugg.id}>
                  {idx > 0 && <div className="border-t border-sadak-border mx-4" />}
                  <SuggestionRow
                    sugg={sugg}
                    post={post}
                    user={user}
                    t={t}
                    onHelpful={() => handleHelpful(sugg)}
                    onDeleteSugg={() => handleDeleteSuggestion(sugg)}
                    onFlag={() => { setFlagTarget({ type: 'suggestion', id: sugg.id }); setFlagOpen(true) }}
                    onMarkBest={() => handleSetBest(sugg.id)}
                    votingIds={votingIds}
                    bestingIds={bestingIds}
                    replyingTo={replyingTo}
                    onReply={(s) => {
                      if (!user) { navigate('/login'); return }
                      if (replyingTo?.id === s.id) {
                        setReplyingTo(null)
                      } else {
                        setReplyingTo({ id: s.id, name: s.author?.name || '' })
                        setTimeout(() => textareaRef.current?.focus(), 50)
                      }
                    }}
                    onDeleteReply={async (reply) => {
                      if (!window.confirm(t('deleteReply') + '?')) return
                      try {
                        await deleteSuggestion(reply.id)
                        await loadSuggestions(sort)
                      } catch {
                        showGlobalToast(t('couldNotSend'), 'error')
                      }
                    }}
                    onFlagReply={(reply) => { setFlagTarget({ type: 'suggestion', id: reply.id }); setFlagOpen(true) }}
                    navigate={navigate}
                    lang={lang}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Kindness note */}
          <div
            className="text-sadak-muted bg-sadak-tint rounded-xl px-4 py-3"
            style={{ fontSize: '13px' }}
          >
            {t('kindnessNote')}
          </div>
        </div>
      </div>

      {/* ── Fixed reply box ── */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 bg-sadak-card border-t border-sadak-border"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="max-w-2xl mx-auto px-4 pt-3">
        {!user ? (
          <button
            onClick={() => navigate('/login')}
            className="w-full min-h-[48px] bg-sadak-tint border border-sadak-border text-sadak-brand font-semibold text-sm rounded-xl mb-3 hover:bg-sadak-brand hover:text-white transition-colors"
          >
            {t('logInToSuggest')}
          </button>
        ) : (
          <div className="flex flex-col pb-3 gap-1">
            {/* Reply strip — shown only when in reply mode */}
            {replyingTo && (
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="flex items-center gap-1.5 text-xs text-sadak-muted min-w-0">
                  <CornerDownRight size={13} className="text-sadak-brand shrink-0" />
                  <span className="truncate">
                    {(() => {
                      const tpl = t('replyingTo')
                      const [before, after] = tpl.split('{name}')
                      return <>{before}<strong className="text-sadak-ink">{replyingTo.name}</strong>{after}</>
                    })()}
                  </span>
                </span>
                <button
                  onClick={() => setReplyingTo(null)}
                  aria-label={t('cancelReply')}
                  className="flex items-center gap-1 text-xs font-semibold text-sadak-brand min-h-[44px] px-2 shrink-0"
                >
                  <X size={14} />
                  {t('cancelReply')}
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 flex flex-col">
                <textarea
                  ref={textareaRef}
                  value={replyText}
                  onChange={e => setReplyText(e.target.value.slice(0, 500))}
                  maxLength={500}
                  rows={1}
                  placeholder={replyingTo ? t('writeReply') : t('writeSuggestion')}
                  className={[
                    'w-full border px-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 bg-sadak-bg text-sadak-ink placeholder:text-sadak-muted transition-colors',
                    replyingTo ? 'border-sadak-brand' : 'border-sadak-border focus:border-sadak-brand',
                  ].join(' ')}
                  style={{ minHeight: '48px', maxHeight: '120px', overflowY: 'auto', borderRadius: '14px', paddingTop: '14px', paddingBottom: '14px' }}
                />
                {replyText.length > 400 && (
                  <p className="text-xs text-sadak-muted text-right mt-0.5">{replyText.length} / 500</p>
                )}
              </div>
              <button
                onClick={handleSendSuggestion}
                disabled={!replyText.trim() || sendingReply}
                aria-label="Send"
                className="flex items-center justify-center bg-sadak-brand text-white rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 shrink-0"
                style={{ width: '48px', height: '48px' }}
              >
                {sendingReply ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
              </button>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  )
}

// ── Suggestion row ────────────────────────────────────────────────────────────
function SuggestionRow({
  sugg, post, user, t, isBest = false,
  onHelpful, onDeleteSugg, onFlag, onMarkBest, onRemoveBest,
  votingIds, bestingIds,
  replyingTo, onReply, onDeleteReply, onFlagReply,
  navigate, lang,
}) {
  const isVoting = !!votingIds[sugg.id]
  const isBesting = !!bestingIds[sugg.id]
  const isReplyingToThis = replyingTo?.id === sugg.id

  // Local expand state: show all replies for this suggestion
  const [expanded, setExpanded] = useState(false)

  const canMarkBest = !isBest && post.is_mine && !sugg.is_mine && !sugg.is_hidden && sugg.id !== post.best_suggestion_id

  // replies is flat array: { id, parent_id, text, author_name, is_mine, is_hidden, created_at }
  const replies = sugg.replies || []
  const shownReplies = expanded ? replies : replies.slice(0, 2)
  const hiddenCount = replies.length - 2

  // Best suggestion: its own tinted card with rounded-2xl
  if (isBest) {
    return (
      <div
        className={[
          'border rounded-2xl p-4 bg-sadak-tint border-sadak-brand transition-all',
          sugg.is_hidden ? 'opacity-60' : '',
          isReplyingToThis ? 'outline outline-2 outline-sadak-brand outline-offset-[6px]' : '',
        ].join(' ')}
      >
        {/* Best label */}
        <div className="flex items-center gap-1.5 text-xs font-semibold text-sadak-brand mb-3">
          <CheckCircle size={14} />
          <span>{t('bestSuggestion')} · {t('chosenByPoster')}</span>
        </div>

        <SuggestionContent
          sugg={sugg}
          post={post}
          user={user}
          t={t}
          isBest={isBest}
          isVoting={isVoting}
          isBesting={isBesting}
          isReplyingToThis={isReplyingToThis}
          canMarkBest={canMarkBest}
          onHelpful={onHelpful}
          onReply={onReply}
          onMarkBest={onMarkBest}
          onRemoveBest={onRemoveBest}
          onDeleteSugg={onDeleteSugg}
          onFlag={onFlag}
          shownReplies={shownReplies}
          replies={replies}
          expanded={expanded}
          hiddenCount={hiddenCount}
          setExpanded={setExpanded}
          onDeleteReply={onDeleteReply}
          onFlagReply={onFlagReply}
          lang={lang}
        />
      </div>
    )
  }

  // Regular suggestion — rendered inside the shared card (no own card wrapper)
  return (
    <div
      className={[
        'p-4 transition-all',
        sugg.is_hidden ? 'opacity-60' : '',
        isReplyingToThis ? 'outline outline-2 outline-sadak-brand outline-offset-[-2px] rounded-xl' : '',
      ].join(' ')}
    >
      <SuggestionContent
        sugg={sugg}
        post={post}
        user={user}
        t={t}
        isBest={isBest}
        isVoting={isVoting}
        isBesting={isBesting}
        isReplyingToThis={isReplyingToThis}
        canMarkBest={canMarkBest}
        onHelpful={onHelpful}
        onReply={onReply}
        onMarkBest={onMarkBest}
        onRemoveBest={onRemoveBest}
        onDeleteSugg={onDeleteSugg}
        onFlag={onFlag}
        shownReplies={shownReplies}
        replies={replies}
        expanded={expanded}
        hiddenCount={hiddenCount}
        setExpanded={setExpanded}
        onDeleteReply={onDeleteReply}
        onFlagReply={onFlagReply}
        lang={lang}
      />
    </div>
  )
}

// ── Suggestion content (shared between best and regular) ──────────────────────
function SuggestionContent({
  sugg, post, user, t, isBest,
  isVoting, isBesting, isReplyingToThis, canMarkBest,
  onHelpful, onReply, onMarkBest, onRemoveBest,
  onDeleteSugg, onFlag,
  shownReplies, replies, expanded, hiddenCount, setExpanded,
  onDeleteReply, onFlagReply,
  lang,
}) {
  return (
    <div className="space-y-2">
      {/* Author row */}
      <div className="flex items-center gap-2">
        <AuthorLink publicId={sugg.author?.public_id}>
          <Avatar
            url={sugg.author?.avatar_url}
            initials={initials(sugg.author?.avatar_initials || sugg.author?.name)}
            size={36}
            tabIndex={-1}
            aria-hidden
          />
        </AuthorLink>
        <div className="min-w-0 flex-1">
          <AuthorLink publicId={sugg.author?.public_id} className="text-xs font-semibold text-sadak-ink">
            {sugg.author?.name}
          </AuthorLink>
          <span className="text-xs text-sadak-muted ml-1.5">{timeAgo(sugg.created_at, lang)}</span>
        </div>
        {user && (
          <DotsMenu>
            {(close) => (
              <>
                {!sugg.is_mine && (
                  <MenuItem onClick={() => { close(); onFlag() }}>
                    {t('flag_menu_item')}
                  </MenuItem>
                )}
                {sugg.is_mine && (
                  <MenuItem destructive onClick={() => { close(); onDeleteSugg() }}>
                    {t('deleteSuggestion')}
                  </MenuItem>
                )}
              </>
            )}
          </DotsMenu>
        )}
      </div>

      {/* Hidden label */}
      {sugg.is_hidden && (
        <p className="text-xs font-medium" style={{ color: 'var(--color-status-open)' }}>{t('hidden_comment_label')}</p>
      )}

      {/* Text */}
      <p
        className={['text-sadak-ink break-words min-w-0', sugg.is_hidden ? 'text-sadak-muted' : ''].join(' ')}
        style={{ fontSize: '14px', whiteSpace: 'pre-line' }}
      >
        {sugg.text}
      </p>

      {/* Action row */}
      <div className="flex items-center gap-2 flex-wrap pt-1">
        {/* Helpful button */}
        <button
          onClick={() => !sugg.is_mine && onHelpful()}
          disabled={sugg.is_mine || isVoting}
          className={[
            'flex items-center gap-1.5 px-3 border transition-all font-bold',
            sugg.i_voted
              ? 'bg-sadak-tint text-sadak-brand border-sadak-brand'
              : 'border-sadak-border text-sadak-ink hover:border-sadak-brand hover:text-sadak-brand hover:bg-sadak-tint',
            (sugg.is_mine || isVoting) ? 'opacity-50 cursor-default' : '',
          ].join(' ')}
          style={{ minHeight: '44px', borderRadius: '12px', fontSize: '13px' }}
        >
          <ThumbsUp size={12} />
          {t('suggestionHelpful')} · {sugg.helpful_count}
        </button>

        {/* Reply button — not shown on hidden suggestions */}
        {!sugg.is_hidden && (
          <button
            onClick={() => onReply(sugg)}
            className={[
              'flex items-center gap-1.5 px-3 border transition-all font-bold',
              isReplyingToThis
                ? 'bg-sadak-tint text-sadak-brand border-sadak-brand'
                : 'border-sadak-border text-sadak-ink hover:border-sadak-brand hover:text-sadak-brand hover:bg-sadak-tint',
            ].join(' ')}
            style={{ minHeight: '44px', borderRadius: '12px', fontSize: '13px' }}
          >
            <CornerDownRight size={12} />
            {t('replyButton')}
          </button>
        )}

        {/* Mark as best */}
        {canMarkBest && (
          <button
            onClick={onMarkBest}
            disabled={isBesting}
            className="flex items-center gap-1.5 px-3 border border-sadak-border text-sadak-ink hover:border-sadak-brand hover:text-sadak-brand hover:bg-sadak-tint transition-all font-bold disabled:opacity-50"
            style={{ minHeight: '44px', borderRadius: '12px', fontSize: '13px' }}
          >
            <Award size={12} />
            {t('markAsBest')}
          </button>
        )}

        {/* Remove best */}
        {isBest && post.is_mine && onRemoveBest && (
          <button
            onClick={onRemoveBest}
            className="text-xs text-sadak-brand font-semibold hover:underline min-h-[44px] flex items-center"
          >
            {t('removeBest')}
          </button>
        )}
      </div>

      {/* ── Replies block ── */}
      {replies.length > 0 && (
        <div className="ml-[46px] border-l-2 border-sadak-tint-2 pl-3 mt-2 space-y-3">
          {shownReplies.map(reply => (
            <div
              key={reply.id}
              className={['space-y-1', reply.is_hidden ? 'opacity-60' : ''].join(' ')}
            >
              <div className="flex items-center gap-2">
                {/* Small avatar 28px */}
                <AuthorLink publicId={reply.author_public_id}>
                  <Avatar url={reply.author_avatar_url} initials={initials(reply.author_name)} size={28} tabIndex={-1} aria-hidden />
                </AuthorLink>
                <AuthorLink publicId={reply.author_public_id} className="text-xs font-semibold text-sadak-ink leading-tight">
                  {reply.author_name}
                </AuthorLink>
                <span className="text-xs text-sadak-muted">· {timeAgo(reply.created_at, lang)}</span>
                <div className="ml-auto">
                  {user && (
                    <DotsMenu>
                      {(close) => (
                        reply.is_mine ? (
                          <MenuItem destructive onClick={() => { close(); onDeleteReply(reply) }}>
                            {t('deleteReply')}
                          </MenuItem>
                        ) : (
                          <MenuItem onClick={() => { close(); onFlagReply(reply) }}>
                            {t('flag_menu_item')}
                          </MenuItem>
                        )
                      )}
                    </DotsMenu>
                  )}
                </div>
              </div>
              {reply.is_hidden && (
                <p className="text-xs font-medium ml-9" style={{ color: 'var(--color-status-open)' }}>{t('hidden_comment_label')}</p>
              )}
              <p className={['text-sm ml-9 break-words min-w-0', reply.is_hidden ? 'text-sadak-muted' : 'text-sadak-ink'].join(' ')} style={{ whiteSpace: 'pre-line' }}>
                {reply.text}
              </p>
            </div>
          ))}

          {/* Show more replies */}
          {!expanded && hiddenCount > 0 && (
            <button
              onClick={() => setExpanded(true)}
              className="flex items-center gap-1.5 text-xs font-semibold text-sadak-brand min-h-[36px]"
            >
              <CornerDownRight size={12} />
              {t('showMoreReplies').replace('{n}', hiddenCount)}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
