/**
 * NotificationBell.jsx — shared notification bell for TopBar.
 * Extracted from Navbar.jsx; uses i18n for all visible strings.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bell, CheckCircle, Clock, ThumbsUp, MessageSquare, CornerDownRight, ImageOff,
} from 'lucide-react'
import { getUnreadCount, getNotifications, markRead, markAllRead } from '../api/notifications'
import { timeAgo } from '../utils/time'
import { t } from '../i18n'

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ msg, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000)
    return () => clearTimeout(timer)
  }, [onClose])
  return (
    <div
      className="fixed bottom-6 right-6 z-[9999] bg-sadak-tint-2 text-sadak-text px-5 py-3 rounded-2xl shadow-2xl text-sm font-medium flex items-center gap-3 max-w-xs border border-sadak-border"
      style={{ animation: 'slideUp 0.3s ease-out' }}
    >
      <span className="text-lg">🔔</span>
      <span>{msg}</span>
      <button onClick={onClose} className="ml-auto text-sadak-muted hover:text-sadak-text text-xs">✕</button>
    </div>
  )
}

// ── Type icon ─────────────────────────────────────────────────────────────────
function NotifIcon({ type, isRead }) {
  const baseBg = isRead ? 'bg-sadak-tint' : 'bg-sadak-tint-2'

  if (type === 'suggestion_reply') {
    return (
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${baseBg} text-sadak-brand`}>
        <CornerDownRight size={16} />
      </div>
    )
  }
  if (type === 'post_suggestion') {
    return (
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${baseBg} text-sadak-brand`}>
        <MessageSquare size={16} />
      </div>
    )
  }
  if (type === 'status_fixed') {
    return (
      <div
        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
        style={{ background: 'var(--color-status-fixed-bg)', color: 'var(--color-status-fixed)' }}
      >
        <CheckCircle size={16} />
      </div>
    )
  }
  if (type === 'status_in_progress') {
    return (
      <div
        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
        style={{ background: 'var(--color-status-progress-bg, #FFF1CC)', color: 'var(--color-status-progress-text, #7A5200)' }}
      >
        <Clock size={16} />
      </div>
    )
  }
  if (type === 'upvote_milestone') {
    return (
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${baseBg} text-sadak-brand`}>
        <ThumbsUp size={16} />
      </div>
    )
  }
  if (type === 'avatar_removed') {
    return (
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${baseBg} text-sadak-brand`}>
        <ImageOff size={16} />
      </div>
    )
  }
  // fallback
  return (
    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${baseBg} text-sadak-brand`}>
      <Bell size={16} />
    </div>
  )
}

// ── Build localised message for server-generated strings ─────────────────────
function localiseMessage(n, lang) {
  if (lang !== 'ne') return n.message

  if (n.type === 'suggestion_reply') {
    const suffix = ' replied to your suggestion'
    const idx = n.message.indexOf(suffix)
    if (idx === -1) return n.message
    const name = n.message.slice(0, idx)
    return t('notifReplied', lang).replace('{name}', name)
  }
  if (n.type === 'post_suggestion') {
    const suffix = ' suggested a fix on your post'
    const idx = n.message.indexOf(suffix)
    if (idx === -1) return n.message
    const name = n.message.slice(0, idx)
    return t('notifSuggested', lang).replace('{name}', name)
  }
  if (n.type === 'avatar_removed') {
    return t('notifAvatarRemoved', lang)
  }
  return n.message
}

/**
 * @param {{ lang: string }} props
 */
export default function NotificationBell({ lang = 'en' }) {
  const navigate = useNavigate()
  const [open,       setOpen]       = useState(false)
  const [unread,     setUnread]     = useState(0)
  const [notifs,     setNotifs]     = useState([])
  const [toast,      setToast]      = useState(null)
  const [prevUnread, setPrevUnread] = useState(0)
  const ref = useRef(null)

  const fetchCount = useCallback(async () => {
    try {
      const res = await getUnreadCount()
      const count = res.data.count
      if (count > prevUnread && prevUnread !== 0) {
        const diff = count - prevUnread
        setToast(t('newNotifications', lang).replace('{n}', diff))
      }
      setPrevUnread(count)
      setUnread(count)
    } catch {}
  }, [prevUnread, lang])

  // Poll every 30 seconds
  useEffect(() => {
    fetchCount()
    const interval = setInterval(fetchCount, 30000)
    return () => clearInterval(interval)
  }, [fetchCount])

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const openBell = async () => {
    setOpen(o => !o)
    if (!open) {
      try {
        const res = await getNotifications()
        setNotifs(res.data)
      } catch {}
    }
  }

  const handleMarkAllRead = async () => {
    await markAllRead()
    setNotifs(prev => prev.map(n => ({ ...n, is_read: true })))
    setUnread(0)
  }

  const handleClickNotif = async (n) => {
    if (!n.is_read) {
      await markRead(n.id)
      setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x))
      setUnread(c => Math.max(0, c - 1))
    }
    setOpen(false)
    if (n.type === 'avatar_removed') {
      navigate('/settings')
    } else if (n.report_id) {
      navigate(`/reports/${n.report_id}`)
    } else if (n.post_id) {
      navigate(`/posts/${n.post_id}`)
    }
  }

  // ── Shared row content (icon + text) ──────────────────────────────────────
  const RowInner = ({ n }) => {
    const subtitle = n.post_id && !n.report_id
      ? (n.post_excerpt ? `\u201C${n.post_excerpt}\u201D` : null)
      : (n.report_title || null)

    return (
      <div className="flex items-start gap-3">
        <NotifIcon type={n.type} isRead={n.is_read} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-sadak-text leading-snug">
            {localiseMessage(n, lang)}
          </p>
          {subtitle && (
            <p className="text-xs text-sadak-muted mt-0.5 line-clamp-2 leading-snug">{subtitle}</p>
          )}
          <p className="text-xs text-sadak-muted mt-0.5">{timeAgo(n.created_at, lang)}</p>
        </div>
        {!n.is_read && (
          <span className="w-2 h-2 rounded-full bg-sadak-brand mt-1.5 shrink-0" />
        )}
      </div>
    )
  }

  return (
    <>
      {toast && <Toast msg={toast} onClose={() => setToast(null)} />}

      <div className="relative" ref={ref}>
        <button
          onClick={openBell}
          className="relative flex items-center justify-center w-9 h-9 rounded-full border border-sadak-border hover:border-sadak-brand hover:text-sadak-brand text-sadak-muted transition-colors min-h-[44px] min-w-[44px]"
          aria-label={t('notifications', lang)}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 bg-[#C2410C] text-white text-xs font-extrabold rounded-full min-w-[16px] h-4 flex items-center justify-center px-0.5 leading-none">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>

        {open && (
          <div
            className="absolute right-0 top-full mt-2 w-80 bg-sadak-card rounded-2xl shadow-2xl border border-sadak-border overflow-hidden z-[600]"
            style={{ animation: 'dd-fade 0.15s ease-out' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-sadak-border bg-sadak-tint">
              <p className="font-bold text-sadak-text text-sm">{t('notifications', lang)}</p>
              {unread > 0 && (
                <button
                  onClick={handleMarkAllRead}
                  className="text-xs text-sadak-brand font-semibold hover:underline"
                >
                  {t('markAllRead', lang)}
                </button>
              )}
            </div>

            {/* List — max-h-[26rem] so it fits phone screens */}
            <div className="max-h-[26rem] overflow-y-auto divide-y divide-sadak-border">
              {notifs.length === 0 ? (
                <div className="text-center py-8 text-sadak-muted text-sm">
                  {t('noNotifications', lang)}
                </div>
              ) : (
                notifs.map(n => {
                  const isPostNotif = n.post_id && !n.report_id
                  const rowClass = `block w-full text-left px-4 py-3 hover:bg-sadak-tint transition-colors ${!n.is_read ? 'bg-sadak-tint' : 'bg-sadak-card'}`

                  if (isPostNotif) {
                    return (
                      <Link
                        key={n.id}
                        to={`/posts/${n.post_id}`}
                        onClick={() => handleClickNotif(n)}
                        className={rowClass}
                      >
                        <RowInner n={n} />
                      </Link>
                    )
                  }
                  if (n.report_id) {
                    return (
                      <Link
                        key={n.id}
                        to={`/reports/${n.report_id}`}
                        onClick={() => handleClickNotif(n)}
                        className={rowClass}
                      >
                        <RowInner n={n} />
                      </Link>
                    )
                  }
                  if (n.type === 'avatar_removed') {
                    return (
                      <Link
                        key={n.id}
                        to="/settings"
                        onClick={() => handleClickNotif(n)}
                        className={rowClass}
                      >
                        <RowInner n={n} />
                      </Link>
                    )
                  }
                  // No destination (older types without report_id or post_id)
                  return (
                    <button
                      key={n.id}
                      onClick={() => handleClickNotif(n)}
                      className={rowClass}
                    >
                      <RowInner n={n} />
                    </button>
                  )
                })
              )}
            </div>

            {/* Footer hint */}
            <div className="px-4 py-2 border-t border-sadak-border">
              <p className="text-xs text-sadak-muted text-center">
                {lang === 'ne'
                  ? 'पोस्ट वा रिपोर्ट खोल्न सूचनामा थिच्नुस्।'
                  : 'Tap a notification to open the post or report.'}
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
