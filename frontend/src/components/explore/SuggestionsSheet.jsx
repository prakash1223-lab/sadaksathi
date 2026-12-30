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
import { useNavigate, useLocation } from 'react-router-dom'
import {
  X, ThumbsUp, CornerDownRight, Send, Loader2,
  MoreVertical, AlertTriangle,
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
    <div ref={ref} className="relative shrink-0">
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

// ── Reply row (Facebook style) ────────────────────────────────────────────────
function ReplyRow({ reply, t, lang, user, onDeleteReply, onFlagReply }) {
  return (
    <div className={['flex items-start gap-2 px-3 pt-1.5', reply.is_hidden ? 'opacity-60' : ''].join(' ')}>
      {/* Avatar 28px */}
      <AuthorLink publicId={reply.author_public_id} className="shrink-0">
        <Avatar
          url={reply.author_avatar_url}
          initials={initials(reply.author_name)}
          size={28}
          tabIndex={-1}
          aria-hidden
        />
      </AuthorLink>

      {/* Column: bubble + action row */}
      <div className="min-w-0 flex-1">
        {/* Bubble */}
        <div className="bg-sadak-tint rounded-[18px] px-3 py-2 w-fit max-w-full">
          <AuthorLink
            publicId={reply.author_public_id}
            className="font-bold text-[13px] text-sadak-ink leading-tight"
          >
            {reply.author_name}
          </AuthorLink>
          {reply.is_hidden && (
            <p className="text-[13px] font-medium" style={{ color: 'var(--color-status-open)' }}>
              {t('hidden_comment_label')}
            </p>
          )}
          <p
            className={[
              'text-[14px] leading-[1.4] break-words',
              reply.is_hidden ? 'text-sadak-muted' : 'text-sadak-ink',
            ].join(' ')}
            style={{ whiteSpace: 'pre-line' }}
          >
            {reply.text}
          </p>
        </div>

        {/* Action row */}
        <div className="flex items-center gap-1 px-1.5 mt-0.5">
          <span className="text-xs text-sadak-muted">{timeAgo(reply.created_at, lang)}</span>
          {user && (
            <button
              onClick={() => reply.is_mine ? onDeleteReply(reply) : onFlagReply(reply)}
              className="text-xs font-bold text-sadak-muted hover:text-sadak-brand min-h-[44px] px-1.5 transition-colors"
            >
              {reply.is_mine ? t('deleteReply') : t('flag_menu_item')}
            </button>
          )}
        </div>
      </div>

      {/* Three-dot button */}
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
  )
}

// ── Suggestion row (Facebook style) ──────────────────────────────────────────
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
    <div className={sugg.is_hidden ? 'opacity-60' : ''}>
      {/* Main suggestion row: [avatar] [column] [three-dot] */}
      <div className="flex items-start gap-2 px-3 pt-1.5">
        {/* Avatar 36px */}
        <AuthorLink publicId={sugg.author?.public_id} className="shrink-0">
          <Avatar
            url={sugg.author?.avatar_url}
            initials={initials(sugg.author?.avatar_initials || sugg.author?.name)}
            size={36}
            tabIndex={-1}
            aria-hidden
          />
        </AuthorLink>

        {/* Column: bubble + action row */}
        <div className="min-w-0 flex-1">
          {/* Bubble */}
          <div className="bg-sadak-tint rounded-[18px] px-3 py-2 w-fit max-w-full">
            <div className="flex items-baseline gap-1 flex-wrap">
              <AuthorLink
                publicId={sugg.author?.public_id}
                className="font-bold text-[13px] text-sadak-ink leading-tight"
              >
                {sugg.author?.name}
              </AuthorLink>
              {isBest && (
                <span className="text-[13px] font-semibold" style={{ color: 'var(--color-brand)' }}>
                  · {t('bestSuggestion')}
                </span>
              )}
            </div>
            {sugg.is_hidden && (
              <p className="text-[13px] font-medium" style={{ color: 'var(--color-status-open)' }}>
                {t('hidden_comment_label')}
              </p>
            )}
            <p
              className={[
                'text-[14px] leading-[1.4] break-words',
                sugg.is_hidden ? 'text-sadak-muted' : 'text-sadak-ink',
              ].join(' ')}
              style={{ whiteSpace: 'pre-line' }}
            >
              {sugg.text}
            </p>
          </div>

          {/* Action row */}
          <div className="flex items-center gap-1 px-1.5 mt-0.5">
            <span className="text-xs text-sadak-muted">{timeAgo(sugg.created_at, lang)}</span>

            {/* Helpful — hidden on own suggestion */}
            {!sugg.is_mine && (
              <button
                onClick={() => onHelpful()}
                disabled={isVoting}
                className={[
                  'text-xs font-bold min-h-[44px] px-1.5 transition-colors',
                  sugg.i_voted ? 'text-sadak-brand' : 'text-sadak-muted hover:text-sadak-brand',
                  isVoting ? 'opacity-50 cursor-default' : '',
                ].join(' ')}
              >
                {t('suggestionHelpful')}
              </button>
            )}

            {/* Reply */}
            {!sugg.is_hidden && (
              <button
                onClick={() => onReply(sugg)}
                className={[
                  'text-xs font-bold min-h-[44px] px-1.5 transition-colors',
                  isReplyingToThis ? 'text-sadak-brand' : 'text-sadak-muted hover:text-sadak-brand',
                ].join(' ')}
              >
                {t('replyButton')}
              </button>
            )}

            {/* Helpful count — right side, no "Helpful" word */}
            {sugg.helpful_count > 0 && (
              <div className="ml-auto flex items-center gap-1">
                <ThumbsUp size={12} className="text-sadak-muted" />
                <span className="text-xs text-sadak-muted">{sugg.helpful_count}</span>
              </div>
            )}
          </div>
        </div>

        {/* Three-dot button */}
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

      {/* Replies — indented, avatar 28px, pl-14 */}
      {replies.length > 0 && (
        <div className="pl-14 mt-1">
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
              className="flex items-center gap-1.5 text-xs font-semibold text-sadak-brand min-h-[44px] px-3"
            >
              <CornerDownRight size={12} />
              {hiddenCount === 1
                ? t('showOneMoreReply')
                : t('showMoreReplies').replace('{n}', hiddenCount)}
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
 * @param {boolean}  props.open          — trigger to navigate (open the sheet)
 * @param {string}   props.postId        — post id to load suggestions for
 * @param {number}   [props.bestId]      — accepted but not used for the Best label (use s.is_best)
 * @param {function} props.onClose       — called when the user closes the sheet (X or backdrop)
 * @param {function} props.onCountChange — called with the new suggestion count after add/delete
 */
export default function SuggestionsSheet({
  open,
  postId,
  onClose,
  onCountChange,
}) {
  const navigate   = useNavigate()
  const location   = useLocation()
  const { user }   = useAuth()
  const { lang }   = useSettings()
  const t = useCallback((key) => tr(key, lang), [lang])

  // The sheet is open when location.state?.suggestionsSheet === postId
  const isOpen = location.state?.suggestionsSheet === postId

  // When the `open` prop transitions to true, push a history entry
  useEffect(() => {
    if (open && postId) {
      navigate(
        location.pathname + location.search + '#suggestions-' + postId,
        { state: { suggestionsSheet: postId }, replace: false },
      )
    }
  }, [open, postId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Close via navigate(-1) and notify parent to reset open prop
  const closeSheet = useCallback(() => {
    onClose?.()
    navigate(-1)
  }, [navigate, onClose])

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
    if (isOpen && postId) {
      load()
    }
  }, [isOpen, postId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Body scroll lock ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [isOpen])

  // ── Keyboard: Escape closes ────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return
    const handler = (e) => {
      if (e.key === 'Escape' && !flagOpen) closeSheet()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, flagOpen, closeSheet])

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
          closeSheet()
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

  if (!isOpen) return null

  // ── Visible suggestions ────────────────────────────────────────────────────
  const visibleSuggestions = suggestions.filter(s =>
    !s.is_hidden || s.is_mine || user?.is_admin,
  )

  // Sort: is_best first, then the rest
  const bestSugg = visibleSuggestions.find(s => s.is_best === true) || null
  const listSuggs = visibleSuggestions.filter(s => !s.is_best)

  // ── Sheet markup ───────────────────────────────────────────────────────────
  const sheetContent = (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[1200] bg-black/50"
        onClick={closeSheet}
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
            onClick={closeSheet}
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

          {/* Best suggestion first */}
          {!loading && !error && bestSugg && (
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
          )}

          {/* Regular suggestions */}
          {!loading && !error && listSuggs.map((sugg) => (
            <SuggRow
              key={sugg.id}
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
          ))}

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
              onClick={() => navigate('/login')}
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
                {/* My avatar 36px */}
                <div className="shrink-0 mb-1">
                  <Avatar
                    url={user.avatar_url}
                    initials={initials(user.name)}
                    size={36}
                  />
                </div>
                {/* Input pill */}
                <div className="flex-1 flex flex-col">
                  <textarea
                    ref={textareaRef}
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, 500))}
                    maxLength={500}
                    rows={1}
                    placeholder={replyingTo ? t('writeReply') : t('writeSuggestion')}
                    className={[
                      'rounded-full h-[44px] bg-sadak-tint border-0 focus:ring-2 focus:ring-sadak-brand/40 px-4 text-sm text-sadak-ink placeholder:text-sadak-muted flex-1 resize-none focus:outline-none transition-colors',
                      replyingTo ? 'ring-2 ring-sadak-brand/40' : '',
                    ].join(' ')}
                    style={{
                      minHeight: '44px',
                      maxHeight: '120px',
                      overflowY: 'auto',
                      paddingTop: '12px',
                      paddingBottom: '12px',
                    }}
                  />
                  {text.length > 400 && (
                    <p className="text-xs text-sadak-muted text-right mt-0.5">{text.length} / 500</p>
                  )}
                </div>
                {/* Send button 44px round brand */}
                <button
                  onClick={handleSend}
                  disabled={!text.trim() || sending}
                  aria-label={t('post')}
                  className="w-[44px] h-[44px] rounded-full bg-sadak-brand flex items-center justify-center shrink-0 hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 mb-1"
                >
                  {sending
                    ? <Loader2 size={18} className="animate-spin text-white" />
                    : <Send size={18} className="text-white" />}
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
