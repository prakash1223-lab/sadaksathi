/**
 * NotificationBell.jsx — shared notification bell for TopBar.
 * Extracted from Navbar.jsx; uses i18n for all visible strings.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
  }, [prevUnread])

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
    if (n.report_id) navigate(`/reports/${n.report_id}`)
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

            {/* List — max-h-72 so it fits on small phone screens */}
            <div className="max-h-72 overflow-y-auto divide-y divide-sadak-border">
              {notifs.length === 0 ? (
                <div className="text-center py-8 text-sadak-muted text-sm">
                  {t('noNotifications', lang)}
                </div>
              ) : (
                notifs.map(n =>
                  n.report_id ? (
                    <Link
                      key={n.id}
                      to={`/reports/${n.report_id}`}
                      onClick={() => handleClickNotif(n)}
                      className={`block w-full text-left px-4 py-3 hover:bg-sadak-tint transition-colors ${!n.is_read ? 'bg-sadak-tint' : 'bg-sadak-card'}`}
                    >
                      <div className="flex items-start gap-2">
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-sadak-brand mt-1.5 shrink-0" />}
                        <div className={!n.is_read ? '' : 'ml-4'}>
                          <p className="text-sm text-sadak-text leading-snug">{n.message}</p>
                          {n.report_title && (
                            <p className="text-xs text-sadak-muted mt-0.5 truncate">{n.report_title}</p>
                          )}
                          <p className="text-xs text-sadak-muted mt-0.5">{timeAgo(n.created_at)}</p>
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <button
                      key={n.id}
                      onClick={() => handleClickNotif(n)}
                      className={`w-full text-left px-4 py-3 hover:bg-sadak-tint transition-colors ${!n.is_read ? 'bg-sadak-tint' : 'bg-sadak-card'}`}
                    >
                      <div className="flex items-start gap-2">
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-sadak-brand mt-1.5 shrink-0" />}
                        <div className={!n.is_read ? '' : 'ml-4'}>
                          <p className="text-sm text-sadak-text leading-snug">{n.message}</p>
                          {n.report_title && (
                            <p className="text-xs text-sadak-muted mt-0.5 truncate">{n.report_title}</p>
                          )}
                          <p className="text-xs text-sadak-muted mt-0.5">{timeAgo(n.created_at)}</p>
                        </div>
                      </div>
                    </button>
                  )
                )
              )}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
