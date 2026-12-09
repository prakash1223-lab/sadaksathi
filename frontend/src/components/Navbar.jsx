import { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getUnreadCount, getNotifications, markRead, markAllRead } from '../api/notifications'
import { timeAgo } from '../utils/time'

// ── Helpers ───────────────────────────────────────────────────────────────────
function avatarColor(name = '') {
  // Use a single sadak-brand color for the avatar background — no randomised red/blue Tailwind classes
  return 'bg-[#C2410C]'
}
function initials(name = '') {
  const p = name.trim().split(' ')
  return p.length >= 2 ? (p[0][0] + p[p.length - 1][0]).toUpperCase() : name.slice(0,2).toUpperCase()
}


// ── Toast component ───────────────────────────────────────────────────────────
function Toast({ msg, onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 4000); return () => clearTimeout(t) }, [onClose])
  return (
    <div className="fixed bottom-6 right-6 z-[9999] bg-gray-900 text-white px-5 py-3 rounded-2xl shadow-2xl text-sm font-medium flex items-center gap-3 max-w-xs"
      style={{ animation: 'slideUp 0.3s ease-out' }}>
      <span className="text-lg">🔔</span>
      <span>{msg}</span>
      <button onClick={onClose} className="ml-auto text-gray-400 hover:text-white text-xs">✕</button>
    </div>
  )
}

// ── Notification bell dropdown ────────────────────────────────────────────────
function NotificationBell({ user }) {
  const navigate = useNavigate()
  const [open,        setOpen]        = useState(false)
  const [unread,      setUnread]      = useState(0)
  const [notifs,      setNotifs]      = useState([])
  const [toast,       setToast]       = useState(null)
  const [prevUnread,  setPrevUnread]  = useState(0)
  const ref = useRef(null)

  const fetchCount = useCallback(async () => {
    try {
      const res = await getUnreadCount()
      const count = res.data.count
      // Show toast if new notifications arrived
      if (count > prevUnread && prevUnread !== 0) {
        const diff = count - prevUnread
        setToast(`You have ${diff} new notification${diff > 1 ? 's' : ''}!`)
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
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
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
        <button onClick={openBell}
          className="relative flex items-center justify-center w-8 h-8 rounded-full border border-[#E4E2DD] hover:border-[#C2410C] hover:text-[#C2410C] text-[#4B5563] transition-colors"
          aria-label="Notifications">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
          </svg>
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 bg-[#C2410C] text-white text-xs font-extrabold rounded-full min-w-[16px] h-4 flex items-center justify-center px-0.5 leading-none">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-[#E4E2DD] overflow-hidden z-50"
            style={{ animation: 'dd-fade 0.15s ease-out' }}>
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E4E2DD] bg-[#FAFAF8]">
              <p className="font-bold text-[#111111] text-sm">Notifications</p>
              {unread > 0 && (
                <button onClick={handleMarkAllRead}
                  className="text-xs text-[#C2410C] font-semibold hover:underline">
                  Mark all read
                </button>
              )}
            </div>

            {/* List */}
            <div className="max-h-80 overflow-y-auto divide-y divide-[#E4E2DD]">
              {notifs.length === 0 ? (
                <div className="text-center py-8 text-[#4B5563] text-sm">
                  No notifications yet
                </div>
              ) : notifs.map(n => (
                n.report_id ? (
                  <Link
                    key={n.id}
                    to={`/reports/${n.report_id}`}
                    onClick={() => handleClickNotif(n)}
                    className={`block w-full text-left px-4 py-3 hover:bg-[#F4ECE6] transition-colors ${
                      !n.is_read ? 'bg-[#F4ECE6]' : 'bg-white'
                    }`}>
                    <div className="flex items-start gap-2">
                      {!n.is_read && (
                        <span className="w-2 h-2 rounded-full bg-[#C2410C] mt-1.5 shrink-0" />
                      )}
                      <div className={!n.is_read ? '' : 'ml-4'}>
                        <p className="text-sm text-[#111111] leading-snug">{n.message}</p>
                        {n.report_title && (
                          <p className="text-xs text-[#4B5563] mt-0.5 truncate">{n.report_title}</p>
                        )}
                        <p className="text-xs text-[#4B5563] mt-0.5">{timeAgo(n.created_at)}</p>
                      </div>
                    </div>
                  </Link>
                ) : (
                  <button key={n.id} onClick={() => handleClickNotif(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-[#F4ECE6] transition-colors ${
                      !n.is_read ? 'bg-[#F4ECE6]' : 'bg-white'
                    }`}>
                    <div className="flex items-start gap-2">
                      {!n.is_read && (
                        <span className="w-2 h-2 rounded-full bg-[#C2410C] mt-1.5 shrink-0" />
                      )}
                      <div className={!n.is_read ? '' : 'ml-4'}>
                        <p className="text-sm text-[#111111] leading-snug">{n.message}</p>
                        {n.report_title && (
                          <p className="text-xs text-[#4B5563] mt-0.5 truncate">{n.report_title}</p>
                        )}
                        <p className="text-xs text-[#4B5563] mt-0.5">{timeAgo(n.created_at)}</p>
                      </div>
                    </div>
                  </button>
                )
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}

// ── Main Navbar ───────────────────────────────────────────────────────────────
export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const handleLogout = () => { setOpen(false); logout(); navigate('/login') }
  const go = (path) => { setOpen(false); navigate(path) }

  return (
    <>
      <style>{`
        @keyframes dd-fade {
          from { opacity: 0; transform: translateY(-6px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        .dd-animate { animation: dd-fade 0.15s ease-out forwards; }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <nav className="bg-white border-b border-[#E4E2DD] text-[#111111]">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-xl shrink-0 text-[#111111]">
            SadakSathi
            <span className="text-sm font-normal text-[#4B5563] hidden sm:inline">सडक साथी</span>
          </Link>

          <div className="flex items-center gap-3 text-sm">
            {user ? (
              <>
                <Link to="/report/new"
                  className="bg-[#C2410C] text-white px-3 py-1.5 rounded-full font-semibold hover:bg-[#111111] transition-colors text-xs whitespace-nowrap">
                  + Report Problem
                </Link>

                {user.is_admin && (
                  <Link to="/admin" className="hover:text-[#C2410C] transition-colors text-xs hidden sm:inline text-[#4B5563]">
                    Admin
                  </Link>
                )}

                {/* Notification bell */}
                <NotificationBell user={user} />

                {/* User dropdown */}
                <div className="relative" ref={ref}>
                  <button onClick={() => setOpen(o => !o)}
                    aria-expanded={open}
                    className="flex items-center gap-1.5 border border-[#E4E2DD] hover:border-[#C2410C] px-2.5 py-1.5 rounded-full transition-colors bg-white">
                    <div className="bg-[#C2410C] w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0">
                      {initials(user.name)}
                    </div>
                    <span className="hidden sm:inline text-sm font-medium leading-none text-[#111111]">
                      {user.name.split(' ')[0]}
                    </span>
                    <svg className={`w-3 h-3 text-[#4B5563] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {open && (
                    <div className="dd-animate absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-xl border border-[#E4E2DD] overflow-hidden z-50">
                      <div className="flex items-center gap-3 px-4 py-3 bg-[#FAFAF8] border-b border-[#E4E2DD]">
                        <div className="bg-[#C2410C] w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0">
                          {initials(user.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111111] text-sm truncate">{user.name}</p>
                          <p className="text-xs text-[#4B5563] truncate">{user.phone}</p>
                        </div>
                      </div>
                      <div className="py-1">
                        {[
                          { label:'My Profile',     path:'/profile'   },
                          { label:'Settings',       path:'/settings'  },
                          { label:'View Map',       path:'/map'       },
                          { label:'Report Problem', path:'/report/new'},
                        ].map(item => (
                          <button key={item.path} onClick={() => go(item.path)}
                            className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-[#111111] hover:bg-[#F4ECE6] hover:text-[#C2410C] transition-colors text-left">
                            {item.label}
                          </button>
                        ))}
                      </div>
                      <div className="border-t border-[#E4E2DD]">
                        <button onClick={handleLogout}
                          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-[#C2410C] font-medium hover:bg-[#F4ECE6] transition-colors text-left">
                          Logout
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Link to="/login" className="text-[#4B5563] hover:text-[#C2410C] transition-colors">Login</Link>
                <Link to="/register"
                  className="bg-[#C2410C] text-white px-3 py-1.5 rounded-full font-semibold hover:bg-[#111111] transition-colors text-xs">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>
    </>
  )
}
