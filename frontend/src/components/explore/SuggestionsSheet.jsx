/**
 * SuggestionsSheet.jsx
 *
 * A Facebook-style suggestions panel opened from a PostCard.
 * - Phone:   bottom sheet, 90dvh
 * - md+:     centred modal, ~560px wide
 *
 * Rendered via ReactDOM.createPortal so it never sits inside the card's
 * clickable element, and taps inside it cannot trigger the card's navigation.
 *
 * Z-index ladder:
 *   BottomNav / "+" FAB    z-[1100]
 *   SuggestionsSheet       z-[1200]   (above BottomNav)
 *   Internal DotsMenu      z-[1300]   (above sheet)
 *   Internal FlagModal     z-[1300]   (above sheet)
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import ReactDOM from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  X, ThumbsUp, CornerDownRight, Send, Loader2,
  MoreVertical, CheckCircle, AlertTriangle,
} from 'lucide-react'
import Avatar from '../Avatar'
import AuthorLink from '../AuthorLink'
import {
  getSuggestions, addSuggestion, deleteSuggestion,
  voteHelpful, unvoteHelpful,
} from '../../api/posts'
import { createFlag } from '../../api/flags'
import { timeAgo } from '../../utils/time'
import { showGlobalToast } from '../../utils/toast'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { t as tr } from '../../i18n'

// ── Flag reasons (mirrors FlagSheet.jsx) ──────────────────────────────────────
const FLAG_REASONS = [
  { value: 'spam',          key: 'flag_reason_spam' },
  { value: 'abuse',         key: 'flag_reason_abuse' },
  { value: 'personal_info', key: 'flag_reason_personal_info' },
  { value: 'false_info',    key: 'flag_reason_false_info' },
  { value: 'other',         key: 'flag_reason_other' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────
function initials(s = '') {
  if (!s) return '?'
  const parts = s.trim().split(' ')
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : s.slice(0, 2).toUpperCase()
}

// ── Internal DotsMenu (z-[1300], sits above the sheet) ───────────────────────
function SheetDotsMenu({ children }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(o => !o) }}
        aria-label="More options"
        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-sadak-muted hover:text-sadak-ink transition-colors rounded-lg focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <>
          {/* Overlay to close menu on outside click — z-[1300] puts it above sheet */}
          <div
            className="fixed inset-0 z-[1300]"
            onClick={(e) => { e.stopPropagation(); setOpen(false) }}
            aria-hidden="true"
          />
          <div className="absolute right-0 top-full mt-1 z-[1301] bg-sadak-card border border-sadak-border rounded-xl shadow-lg min-w-[180px] py-1">
            {typeof children === 'function' ? children(() => setOpen(false)) : children}
          </div>
        </>
      )}
    </div>
  )
}

function SheetMenuItem({ onClick, children, destructive = false }) {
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

// ── Inline flag modal (z-[1300], sits above the sheet) ───────────────────────
function FlagModal({ open, targetType, targetId, onClose, lang, t }) {
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) { setReason(''); setDetails('') }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  const handleSubmit = async () => {
    if (!reason || submitting) return
    setSubmitting(true)
    try {
      await createFlag({ target_type: targetType, target_id: targetId, reason, details })
      showGlobalToast(t('flag_success'), 'success')
      onClose()
    } catch (err) {
      const status = err.response?.status
      if (status === 409) {
        showGlobalToast(t('flag_already'), 'error')
        onClose()
      } else if (status === 404) {
        showGlobalToast(t('flag_not_found'), 'error')
        onClose()
      } else if (status !== 429) {
        showGlobalToast(
          err.response?.data?.detail || err.response?.data?.message || t('flag_error'),
          'error',
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) return null

  return (
    <>
      <div
        className="fixed inset-0 z-[1300] bg-black/50"
        onClick={(e) => { e.stopPropagation(); onClose() }}
        aria-hidden="true"
      />
      <div
        className={[
          'fixed z-[1300] bg-sadak-card border border-sadak-border',
          'bottom-0 left-0 right-0 rounded-t-2xl',
          'md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-md md:rounded-2xl',
        ].join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={t('flag_title')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-sadak-border">
          <h2 className="text-base font-bold text-sadak-ink">{t('flag_title')}</h2>
          <button
            onClick={onClose}
            aria-label={t('flag_cancel')}
            className="p-2 rounded-full hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={18} className="text-sadak-muted" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-2">
          {FLAG_REASONS.map(({ value, key }) => (
            <label
              key={value}
              className={[
                'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-colors min-h-[44px]',
                reason === value
                  ? 'border-sadak-brand bg-sadak-tint'
                  : 'border-sadak-border hover:bg-sadak-tint',
              ].join(' ')}
            >
              <input
                type="radio"
                name="sheet-flag-reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="accent-[var(--color-brand)] shrink-0"
              />
              <span className="text-sm text-sadak-ink">{t(key)}</span>
            </label>
          ))}
        </div>

        <div className="px-5 pb-4">
          <label className="block text-xs font-semibold text-sadak-muted mb-1.5">
            {t('flag_details_label')}
          </label>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value.slice(0, 300))}
            placeholder={t('flag_details_placeholder')}
            maxLength={300}
            rows={3}
            className="w-full border border-sadak-border rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand bg-sadak-bg text-sadak-ink placeholder:text-sadak-muted transition-all"
          />
          <p className="text-xs text-sadak-muted mt-1 text-right">{details.length}/300</p>
        </div>

        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={onClose}
            className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-3 rounded-xl text-sm hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-border min-h-[44px]"
          >
            {t('flag_cancel')}
          </button>
          <button
            onClick={handleSubmit}
            disabled={!reason || submitting}
            className="flex-1 flex items-center justify-center gap-2 bg-sadak-brand text-white font-bold py-3 rounded-xl text-sm hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px]"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {t('flag_submit')}
          </button>
        </div>
      </div>
    </>
  )
}

// ── Reply row ─────────────────────────────────────────────────────────────────
function ReplyRow({ reply, t, lang, user, onDeleteReply, onFlagReply }) {
  return (
    <div className={['space-y-1', reply.is_hidden ? 'opacity-60' : ''].join(' ')}>
      <div className="flex items-center gap-2">
        <AuthorLink publicId={reply.author_public_id}>
          <Avatar
            url={reply.author_avatar_url}
            initials={initials(reply.author_name)}
            size={28}
            tabIndex={-1}
            aria-hidden
          />
        </AuthorLink>
        <AuthorLink
          publicId={reply.author_public_id}
          className="text-xs font-semibold text-sadak-ink leading-tight"
        >
          {reply.author_name}
        </AuthorLink>
        <span className="text-xs text-sadak-muted">· {timeAgo(reply.created_at, lang)}</span>
        <div className="ml-auto">
          {user && (
            <SheetDotsMenu>
              {(close) => (
                reply.is_mine ? (
                  <SheetMenuItem destructive onClick={() => { close(); onDeleteReply(reply) }}>
                    {t('deleteReply')}
                  </SheetMenuItem>
                ) : (
                  <SheetMenuItem onClick={() => { close(); onFlagReply(reply) }}>
                    {t('flag_menu_item')}
                  </SheetMenuItem>
                )
              )}
            </SheetDotsMenu>
          )}
        </div>
      </div>
      {reply.is_hidden && (
        <p className="text-xs font-medium ml-9" style={{ color: 'var(--color-status-open)' }}>
          {t('hidden_comment_label')}
        </p>
      )}
      <p
        className={[
          'text-sm ml-9 break-words min-w-0',
          reply.is_hidden ? 'text-sadak-muted' : 'text-sadak-ink',
        ].join(' ')}
        style={{ whiteSpace: 'pre-line' }}
      >
        {reply.text}
      </p>
    </div>
  )
}

// ── Suggestion row ────────────────────────────────────────────────────────────
function SuggRow({
  sugg, isBest, user, t, lang,
  onHelpful, onReply, onDeleteSugg, onFlag,
  votingIds, replyingTo,
  onDeleteReply, onFlagReply,
}) {
  const [expanded, setExpanded] = useState(false)
  const isVoting = !!votingIds[sugg.id]
  const isReplyingToThis = replyingTo?.id === sugg.id
  const replies = sugg.replies || []
  const shownReplies = expanded ? replies : replies.slice(0, 2)
  const hiddenCount = replies.length - 2

  return (
    <div
      className={[
        'p-4',
        sugg.is_hidden ? 'opacity-60' : '',
        isReplyingToThis ? 'outline outline-2 outline-sadak-brand outline-offset-[-2px] rounded-xl' : '',
      ].join(' ')}
    >
      {/* Best label */}
      {isBest && (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-sadak-brand mb-2">
          <CheckCircle size={13} />
          <span>{t('bestSuggestion')} · {t('chosenByPoster')}</span>
        </div>
      )}

      {/* Author row */}
      <div className="flex items-center gap-2 mb-2">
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
          <div className="flex items-baseline gap-1.5">
            {/* Name + text in grey bubble */}
          </div>
        </div>
        {user && (
          <SheetDotsMenu>
            {(close) => (
              <>
                {!sugg.is_mine && (
                  <SheetMenuItem onClick={() => { close(); onFlag() }}>
                    {t('flag_menu_item')}
                  </SheetMenuItem>
                )}
                {sugg.is_mine && (
                  <SheetMenuItem destructive onClick={() => { close(); onDeleteSugg() }}>
                    {t('deleteSuggestion')}
                  </SheetMenuItem>
                )}
              </>
            )}
          </SheetDotsMenu>
        )}
      </div>

      {/* Grey bubble with name + text */}
      <div className="bg-sadak-tint rounded-2xl px-3 py-2 mb-2">
        <AuthorLink
          publicId={sugg.author?.public_id}
          className="font-semibold text-[13px] text-sadak-ink block leading-tight mb-0.5"
        >
          {sugg.author?.name}
        </AuthorLink>
        {sugg.is_hidden && (
          <p className="text-xs font-medium mb-0.5" style={{ color: 'var(--color-status-open)' }}>
            {t('hidden_comment_label')}
          </p>
        )}
        <p
          className={[
            'break-words min-w-0',
            sugg.is_hidden ? 'text-sadak-muted' : 'text-sadak-ink',
          ].join(' ')}
          style={{ fontSize: '14px', whiteSpace: 'pre-line' }}
        >
          {sugg.text}
        </p>
      </div>

      {/* Under the bubble: time, Helpful, Reply, helpful count */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-sadak-muted">{timeAgo(sugg.created_at, lang)}</span>

        {/* Helpful */}
        <button
          onClick={() => !sugg.is_mine && onHelpful()}
          disabled={sugg.is_mine || isVoting}
          className={[
            'flex items-center gap-1 px-3 border font-semibold transition-all',
            sugg.i_voted
              ? 'bg-sadak-tint text-sadak-brand border-sadak-brand'
              : 'border-sadak-border text-sadak-ink hover:border-sadak-brand hover:text-sadak-brand hover:bg-sadak-tint',
            (sugg.is_mine || isVoting) ? 'opacity-50 cursor-default' : '',
          ].join(' ')}
          style={{ minHeight: '44px', borderRadius: '12px', fontSize: '13px' }}
        >
          <ThumbsUp size={12} />
          {t('suggestionHelpful')}
        </button>

        {/* Reply */}
        {!sugg.is_hidden && (
          <button
            onClick={() => onReply(sugg)}
            className={[
              'flex items-center gap-1 px-3 border font-semibold transition-all',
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

        {/* Helpful count */}
        {sugg.helpful_count > 0 && (
          <span className="text-xs text-sadak-muted ml-auto">
            {sugg.helpful_count} {t('suggestionHelpful')}
          </span>
        )}
      </div>

      {/* Replies */}
      {replies.length > 0 && (
        <div className="ml-[46px] border-l-2 border-sadak-tint-2 pl-3 mt-3 space-y-3">
          {shownReplies.map((reply) => (
            <ReplyRow
              key={reply.id}
              reply={reply}
              t={t}
              lang={lang}
              user={user}
              onDeleteReply={onDeleteReply}
              onFlagReply={onFlagReply}
            />
          ))}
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

// ── Main export ───────────────────────────────────────────────────────────────
/**
 * @param {object} props
 * @param {boolean}  props.open          — whether the sheet is visible
 * @param {string}   props.postId        — post id to load suggestions for
 * @param {number}   props.bestId        — post.best_suggestion_id (may be null)
 * @param {function} props.onClose       — called when the user closes the sheet (X or backdrop)
 * @param {function} props.onCountChange — called with the new suggestion count after add/delete
 */
export default function SuggestionsSheet({
  open,
  postId,
  bestId,
  onClose,
  onCountChange,
}) {
  const navigate   = useNavigate()
  const { user }   = useAuth()
  const { lang }   = useSettings()
  const t = useCallback((key) => tr(key, lang), [lang])

  // ── Sheet state ────────────────────────────────────────────────────────────
  const [suggestions, setSuggestions]   = useState([])
  const [loading,     setLoading]       = useState(false)
  const [error,       setError]         = useState(null)   // null | 'network'

  // Input
  const [text,          setText]        = useState('')
  const [sending,       setSending]     = useState(false)
  const [replyingTo,    setReplyingTo]  = useState(null)   // { id, name } | null
  const textareaRef = useRef(null)

  // Voting
  const [votingIds, setVotingIds] = useState({})

  // Flag modal
  const [flagOpen,   setFlagOpen]   = useState(false)
  const [flagTarget, setFlagTarget] = useState({ type: '', id: null })

  // ── Auto-resize textarea ───────────────────────────────────────────────────
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '48px'
    el.style.height = Math.min(Math.max(el.scrollHeight, 48), 120) + 'px'
  }, [text])

  // ── Load suggestions ───────────────────────────────────────────────────────
  const load = useCallback(async () => {
    if (!postId) return
    setLoading(true)
    setError(null)
    try {
      const res = await getSuggestions(postId, { sort: 'helpful' })
      setSuggestions(res.data)
    } catch {
      setError('network')
    } finally {
      setLoading(false)
    }
  }, [postId])

  const reloadSuggestions = useCallback(async () => {
    if (!postId) return
    try {
      const res = await getSuggestions(postId, { sort: 'helpful' })
      setSuggestions(res.data)
    } catch {}
  }, [postId])

  // Load when sheet opens
  useEffect(() => {
    if (open && postId) {
      load()
    }
  }, [open, postId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── History management ─────────────────────────────────────────────────────
  // Push a history entry when the sheet opens so the Back button closes it.
  // X and backdrop close must NOT push or pop history.
  useEffect(() => {
    if (!open) return
    // Push a marker entry
    const marker = `#suggestions-${postId}`
    window.history.pushState({ suggestionsSheet: postId }, '', window.location.pathname + marker)

    const handlePopState = (e) => {
      // User pressed Back — close sheet and stay on the page (hash is already gone)
      onClose()
    }
    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Close handlers ─────────────────────────────────────────────────────────
  // For X and backdrop: use history.replaceState to remove the marker entry
  // so there's no extra entry left in the history stack.
  const closeNoHistory = useCallback(() => {
    // Remove the marker from the URL without adding a new entry
    if (window.location.hash.startsWith('#suggestions-')) {
      window.history.replaceState(null, '', window.location.pathname)
    }
    onClose()
  }, [onClose])

  // ── Body scroll lock ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  // ── Keyboard: Escape closes ────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (e.key === 'Escape' && !flagOpen) closeNoHistory()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, flagOpen, closeNoHistory])

  // ── Helpful vote ───────────────────────────────────────────────────────────
  const handleHelpful = async (sugg) => {
    if (!user) { navigate('/login'); return }
    if (sugg.is_mine || votingIds[sugg.id]) return

    // Optimistic update
    setSuggestions(prev => prev.map(s =>
      s.id === sugg.id
        ? { ...s, i_voted: !s.i_voted, helpful_count: s.helpful_count + (s.i_voted ? -1 : 1) }
        : s,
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
      setSuggestions(prev => prev.map(s =>
        s.id === sugg.id
          ? { ...s, i_voted: sugg.i_voted, helpful_count: sugg.helpful_count }
          : s,
      ))
      if (status === 409 || status === 404) await reloadSuggestions()
    } finally {
      setVotingIds(v => { const n = { ...v }; delete n[sugg.id]; return n })
    }
  }

  // ── Delete suggestion ──────────────────────────────────────────────────────
  const handleDeleteSugg = async (sugg) => {
    if (!window.confirm(t('deleteSuggestionConfirm'))) return
    try {
      await deleteSuggestion(sugg.id)
      setSuggestions(prev => prev.filter(s => s.id !== sugg.id))
      const newCount = suggestions.filter(s => s.id !== sugg.id).length
      onCountChange?.(newCount)
      showGlobalToast(t('suggestionDeleted'), 'success')
    } catch {
      showGlobalToast(t('couldNotSend'), 'error')
    }
  }

  // ── Delete reply ───────────────────────────────────────────────────────────
  const handleDeleteReply = async (reply) => {
    if (!window.confirm(t('deleteReply') + '?')) return
    try {
      await deleteSuggestion(reply.id)
      await reloadSuggestions()
    } catch {
      showGlobalToast(t('couldNotSend'), 'error')
    }
  }

  // ── Send suggestion / reply ────────────────────────────────────────────────
  const handleSend = async () => {
    if (!text.trim() || sending) return
    setSending(true)
    try {
      const body = replyingTo
        ? { text: text.trim(), parent_id: replyingTo.id }
        : { text: text.trim() }
      const res = await addSuggestion(postId, body)
      if (replyingTo) {
        setText('')
        setReplyingTo(null)
        await reloadSuggestions()
      } else {
        const updated = [res.data, ...suggestions]
        setSuggestions(updated)
        onCountChange?.(updated.length)
        setText('')
      }
    } catch (err) {
      const status = err.response?.status
      if (status === 400) {
        showGlobalToast(
          err.response?.data?.detail || err.response?.data?.message || t('couldNotSend'),
          'error',
        )
      } else if (status === 404) {
        if (replyingTo) {
          showGlobalToast(t('couldNotSend'), 'error')
          setReplyingTo(null)
        } else {
          showGlobalToast(t('postGone'), 'error')
          closeNoHistory()
        }
      } else {
        showGlobalToast(t('couldNotSend'), 'error')
      }
    } finally {
      setSending(false)
    }
  }

  // ── Reply toggle ───────────────────────────────────────────────────────────
  const handleReplyToggle = (sugg) => {
    if (!user) { navigate('/login'); return }
    if (replyingTo?.id === sugg.id) {
      setReplyingTo(null)
    } else {
      setReplyingTo({ id: sugg.id, name: sugg.author?.name || '' })
      setTimeout(() => textareaRef.current?.focus(), 50)
    }
  }

  if (!open) return null

  // ── Visible suggestions ────────────────────────────────────────────────────
  const visibleSuggestions = suggestions.filter(s =>
    !s.is_hidden || s.is_mine || user?.is_admin,
  )
  const bestSugg = bestId ? visibleSuggestions.find(s => s.id === bestId) : null
  const listSuggs = visibleSuggestions.filter(s => s.id !== bestId)

  // ── Sheet markup ───────────────────────────────────────────────────────────
  const sheetContent = (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[1200] bg-black/50"
        onClick={closeNoHistory}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        className={[
          'fixed z-[1200] flex flex-col bg-sadak-card',
          // Phone: bottom sheet 90dvh
          'bottom-0 left-0 right-0 rounded-t-2xl',
          'h-[90dvh]',
          // md+: centred modal
          'md:bottom-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2',
          'md:w-full md:max-w-[560px] md:h-auto md:max-h-[90dvh]',
          'md:rounded-2xl',
        ].join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={t('suggestionsHeading')}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-sadak-border shrink-0">
          <h2 className="text-base font-bold text-sadak-ink">{t('suggestionsHeading')}</h2>
          <button
            onClick={closeNoHistory}
            aria-label={t('close')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
          >
            <X size={20} className="text-sadak-muted" />
          </button>
        </div>

        {/* ── Scrollable list ── */}
        <div
          className="flex-1 overflow-y-auto"
          style={{
            paddingBottom: user
              ? (replyingTo ? 'calc(140px + env(safe-area-inset-bottom, 0px))' : 'calc(80px + env(safe-area-inset-bottom, 0px))')
              : 'calc(68px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {/* Loading */}
          {loading && (
            <div className="flex items-center justify-center py-12">
              <Loader2 size={22} className="animate-spin text-sadak-muted" />
            </div>
          )}

          {/* Error */}
          {!loading && error && (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center gap-3">
              <AlertTriangle size={24} className="text-sadak-muted" />
              <p className="text-sadak-ink font-semibold text-sm">{t('connectionError')}</p>
              <button
                onClick={load}
                className="bg-sadak-brand text-white font-semibold px-5 py-2.5 rounded-xl text-sm min-h-[44px]"
              >
                {t('retry')}
              </button>
            </div>
          )}

          {/* Empty */}
          {!loading && !error && visibleSuggestions.length === 0 && (
            <p className="text-sm text-sadak-muted text-center py-10 px-4">
              {t('noSuggestionsYet')}
            </p>
          )}

          {/* Best suggestion */}
          {!loading && !error && bestSugg && (
            <div className="mx-4 mt-4 border border-sadak-brand rounded-2xl bg-sadak-tint overflow-hidden">
              <SuggRow
                sugg={bestSugg}
                isBest
                user={user}
                t={t}
                lang={lang}
                onHelpful={() => handleHelpful(bestSugg)}
                onReply={handleReplyToggle}
                onDeleteSugg={() => handleDeleteSugg(bestSugg)}
                onFlag={() => { setFlagTarget({ type: 'suggestion', id: bestSugg.id }); setFlagOpen(true) }}
                votingIds={votingIds}
                replyingTo={replyingTo}
                onDeleteReply={handleDeleteReply}
                onFlagReply={(r) => { setFlagTarget({ type: 'suggestion', id: r.id }); setFlagOpen(true) }}
              />
            </div>
          )}

          {/* Regular suggestions */}
          {!loading && !error && listSuggs.length > 0 && (
            <div className="mx-4 mt-4 mb-2 bg-sadak-card border border-sadak-border rounded-2xl overflow-hidden">
              {listSuggs.map((sugg, idx) => (
                <div key={sugg.id}>
                  {idx > 0 && <div className="border-t border-sadak-border mx-4" />}
                  <SuggRow
                    sugg={sugg}
                    isBest={false}
                    user={user}
                    t={t}
                    lang={lang}
                    onHelpful={() => handleHelpful(sugg)}
                    onReply={handleReplyToggle}
                    onDeleteSugg={() => handleDeleteSugg(sugg)}
                    onFlag={() => { setFlagTarget({ type: 'suggestion', id: sugg.id }); setFlagOpen(true) }}
                    votingIds={votingIds}
                    replyingTo={replyingTo}
                    onDeleteReply={handleDeleteReply}
                    onFlagReply={(r) => { setFlagTarget({ type: 'suggestion', id: r.id }); setFlagOpen(true) }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Kindness note */}
          {!loading && !error && (
            <div
              className="text-sadak-muted bg-sadak-tint rounded-xl px-4 py-3 mx-4 mt-2 mb-4"
              style={{ fontSize: '13px' }}
            >
              {t('kindnessNote')}
            </div>
          )}
        </div>

        {/* ── Fixed input area ── */}
        <div
          className="shrink-0 border-t border-sadak-border bg-sadak-card px-4 pt-3"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 12px), 12px)' }}
        >
          {!user ? (
            <button
              onClick={() => { closeNoHistory(); navigate('/login') }}
              className="w-full min-h-[48px] bg-sadak-tint border border-sadak-border text-sadak-brand font-semibold text-sm rounded-xl mb-1 hover:bg-sadak-brand hover:text-white transition-colors"
            >
              {t('logInToSuggest')}
            </button>
          ) : (
            <div className="flex flex-col gap-1 pb-1">
              {/* Replying to strip */}
              {replyingTo && (
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="flex items-center gap-1.5 text-xs text-sadak-muted min-w-0">
                    <CornerDownRight size={13} className="text-sadak-brand shrink-0" />
                    <span className="truncate">
                      {(() => {
                        const tpl = t('replyingTo')
                        const [before, after] = tpl.split('{name}')
                        return (
                          <>
                            {before}
                            <strong className="text-sadak-ink">{replyingTo.name}</strong>
                            {after}
                          </>
                        )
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
                {/* My avatar */}
                <div className="shrink-0 mb-1">
                  <Avatar
                    url={user.avatar_url}
                    initials={initials(user.name)}
                    size={36}
                  />
                </div>
                {/* Textarea */}
                <div className="flex-1 flex flex-col">
                  <textarea
                    ref={textareaRef}
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, 500))}
                    maxLength={500}
                    rows={1}
                    placeholder={replyingTo ? t('writeReply') : t('writeSuggestion')}
                    className={[
                      'w-full border px-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 bg-sadak-bg text-sadak-ink placeholder:text-sadak-muted transition-colors',
                      replyingTo ? 'border-sadak-brand' : 'border-sadak-border focus:border-sadak-brand',
                    ].join(' ')}
                    style={{
                      minHeight: '48px',
                      maxHeight: '120px',
                      overflowY: 'auto',
                      borderRadius: '14px',
                      paddingTop: '14px',
                      paddingBottom: '14px',
                    }}
                  />
                  {text.length > 400 && (
                    <p className="text-xs text-sadak-muted text-right mt-0.5">{text.length} / 500</p>
                  )}
                </div>
                {/* Send button */}
                <button
                  onClick={handleSend}
                  disabled={!text.trim() || sending}
                  aria-label={t('post')}
                  className="flex items-center justify-center bg-sadak-brand text-white rounded-full hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 shrink-0 mb-1"
                  style={{ width: '44px', height: '44px' }}
                >
                  {sending
                    ? <Loader2 size={18} className="animate-spin" />
                    : <Send size={18} />}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Flag modal — z-[1300] sits above the sheet */}
      <FlagModal
        open={flagOpen}
        targetType={flagTarget.type}
        targetId={flagTarget.id}
        onClose={() => setFlagOpen(false)}
        lang={lang}
        t={t}
      />
    </>
  )

  return ReactDOM.createPortal(sheetContent, document.body)
}
