/**
 * TopBar.jsx — shared top bar for the whole app.
 *
 * Left   : AppLogo
 * Center : Desktop nav links (Home, Explore, Map, Leaderboard)
 * Right  : language toggle · theme toggle · notification bell (logged-in) · avatar+dropdown (logged-in)
 *          · "Report an issue" button (desktop, logged-in)
 *          · Log in / Sign up (logged-out)
 *
 * Mobile : hamburger → drawer (nav links + language toggle + theme toggle + auth links)
 */
import { useState, useRef, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, Sun, Moon, Monitor } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import AppLogo from './AppLogo'
import NotificationBell from './NotificationBell'
import Avatar from './Avatar'
import { t } from '../i18n'

// ── Helpers ───────────────────────────────────────────────────────────────────
function initials(name = '') {
  const parts = name.trim().split(' ')
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase()
}

// ── Nav links definition ──────────────────────────────────────────────────────
const NAV_LINKS = [
  { key: 'navHome',        path: '/' },
  { key: 'navExplore',     path: '/explore' },
  { key: 'navMap',         path: '/map' },
  { key: 'navLeaderboard', path: '/leaderboard' },
]

function isActive(path, pathname) {
  if (path === '/') return pathname === '/'
  return pathname === path || pathname.startsWith(path + '/')
}

// ── Theme toggle button (cycles: system → light → dark → system) ─────────────
function ThemeToggle({ compact = false }) {
  const { theme, setTheme } = useSettings()

  const cycleTheme = () => {
    if (theme === 'system') setTheme('light')
    else if (theme === 'light') setTheme('dark')
    else setTheme('system')
  }

  const icon =
    theme === 'dark' ? <Moon size={15} />
    : theme === 'light' ? <Sun size={15} />
    : <Monitor size={15} />

  if (compact) {
    return (
      <button
        onClick={cycleTheme}
        className="flex items-center gap-1.5 w-full py-2.5 text-sm font-medium text-sadak-muted hover:text-sadak-text transition-colors"
        aria-label="Toggle theme"
      >
        {icon}
        <span className="capitalize">{theme}</span>
      </button>
    )
  }

  return (
    <button
      onClick={cycleTheme}
      className="flex items-center justify-center w-9 h-9 rounded-full border border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand transition-colors min-h-[44px] min-w-[44px]"
      aria-label="Toggle theme"
      title={`Theme: ${theme}`}
    >
      {icon}
    </button>
  )
}

export default function TopBar() {
  const { isLoggedIn, user, logout } = useAuth()
  const { lang, setLang } = useSettings()
  const location = useLocation()
  const navigate = useNavigate()

  const [drawerOpen,  setDrawerOpen]  = useState(false)
  const [avatarOpen,  setAvatarOpen]  = useState(false)
  const avatarRef = useRef(null)

  // Close avatar dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (avatarRef.current && !avatarRef.current.contains(e.target)) setAvatarOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  // Close drawer on route change
  useEffect(() => { setDrawerOpen(false) }, [location.pathname])

  const toggleLang = () => setLang(lang === 'en' ? 'ne' : 'en')

  const handleLogout = () => {
    setAvatarOpen(false)
    logout()
    navigate('/login')
  }

  const userInitials = user?.name ? initials(user.name) : '?'

  return (
    <>
      {/* Keyframe for dropdowns */}
      <style>{`
        @keyframes dd-fade {
          from { opacity: 0; transform: translateY(-6px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <header className="sticky top-0 z-[500] bg-sadak-card border-b border-sadak-border shrink-0">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          {/* Logo */}
          <AppLogo variant="light" size="sm" />

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-6 text-sm text-sadak-text">
            {NAV_LINKS.map(({ key, path }) => (
              <Link
                key={key}
                to={path}
                className={`hover:text-sadak-brand transition-colors font-medium ${
                  isActive(path, location.pathname)
                    ? 'text-sadak-brand font-bold'
                    : ''
                }`}
              >
                {t(key, lang)}
              </Link>
            ))}
          </nav>

          {/* Right side */}
          <div className="flex items-center gap-2">
            {/* Language toggle */}
            <button
              onClick={toggleLang}
              className="hidden sm:inline-flex items-center text-xs font-medium border border-sadak-border rounded-full px-3 py-1.5 text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand transition-colors min-h-[36px]"
            >
              {lang === 'en' ? (
                <span>EN <span className="text-sadak-accent">|</span> <span className="font-['Mukta']">नेपाली</span></span>
              ) : (
                <span><span className="font-['Mukta']">नेपाली</span> <span className="text-sadak-accent">|</span> EN</span>
              )}
            </button>

            {/* Theme toggle */}
            <span className="hidden md:inline-flex"><ThemeToggle /></span>

            {isLoggedIn ? (
              <>
                {/* Report an issue — desktop only */}
                <Link
                  to="/report/new"
                  className="hidden md:inline-flex items-center bg-sadak-brand text-white text-xs font-semibold px-3 py-1.5 rounded-xl min-h-[36px] hover:bg-sadak-tint-2 hover:text-sadak-brand transition-colors whitespace-nowrap"
                >
                  {t('reportAnIssue', lang)}
                </Link>

                {/* Notification bell */}
                <NotificationBell lang={lang} />

                {/* Avatar dropdown */}
                <div className="relative" ref={avatarRef}>
                  <button
                    onClick={() => setAvatarOpen(o => !o)}
                    aria-expanded={avatarOpen}
                    className="rounded-full flex items-center justify-center min-h-[44px] min-w-[44px] hover:opacity-85 transition-opacity"
                  >
                    <Avatar url={user?.avatar_url} initials={userInitials} size={36} variant="brand" />
                  </button>

                  {avatarOpen && (
                    <div
                      className="absolute right-0 top-full mt-2 w-56 bg-sadak-card rounded-2xl shadow-xl border border-sadak-border overflow-hidden z-[600]"
                      style={{ animation: 'dd-fade 0.15s ease-out' }}
                    >
                      {/* User info header */}
                      <div className="flex items-center gap-3 px-4 py-3 bg-sadak-tint border-b border-sadak-border">
                        <div className="bg-sadak-brand w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0">
                          {userInitials}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-sadak-text text-sm truncate">{user.name}</p>
                          <p className="text-xs text-sadak-muted truncate">{user.phone || user.email || ''}</p>
                        </div>
                      </div>

                      <div className="py-1">
                        {[
                          { labelKey: 'myProfile',  path: '/profile'    },
                          { labelKey: 'myReports',  path: '/my-reports' },
                          { labelKey: 'settings',   path: '/settings'   },
                        ].map(item => (
                          <button
                            key={item.path}
                            onClick={() => { setAvatarOpen(false); navigate(item.path) }}
                            className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-sadak-text hover:bg-sadak-tint hover:text-sadak-brand transition-colors text-left"
                          >
                            {t(item.labelKey, lang)}
                          </button>
                        ))}
                        {user?.is_admin && (
                          <button
                            onClick={() => { setAvatarOpen(false); navigate('/admin') }}
                            className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-sadak-text hover:bg-sadak-tint hover:text-sadak-brand transition-colors text-left"
                          >
                            {t('adminLink', lang)}
                          </button>
                        )}
                      </div>

                      <div className="border-t border-sadak-border">
                        <button
                          onClick={handleLogout}
                          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-sadak-brand font-medium hover:bg-sadak-tint transition-colors text-left"
                        >
                          {t('logOut', lang)}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center text-sm font-medium text-sadak-text hover:text-sadak-brand px-3 py-2 min-h-[44px] transition-colors"
                >
                  {t('logIn', lang)}
                </Link>
                <Link
                  to="/register"
                  className="hidden sm:inline-flex items-center bg-sadak-brand text-white text-sm font-semibold px-4 py-2 rounded-xl min-h-[44px] hover:opacity-85 transition-opacity"
                >
                  {t('signUp', lang)}
                </Link>
              </>
            )}

            {/* Mobile hamburger */}
            <button
              className="md:hidden w-9 h-9 flex items-center justify-center text-sadak-muted min-h-[44px] min-w-[44px]"
              onClick={() => setDrawerOpen(o => !o)}
              aria-label={t('menuOpen', lang)}
            >
              {drawerOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {drawerOpen && (
          <div className="md:hidden border-t border-sadak-border bg-sadak-card px-4 pb-4 pt-2 flex flex-col gap-1">
            {NAV_LINKS.map(({ key, path }) => (
              <Link
                key={key}
                to={path}
                className={`py-2.5 text-sm font-medium ${
                  isActive(path, location.pathname)
                    ? 'text-sadak-brand font-bold'
                    : 'text-sadak-text'
                }`}
                onClick={() => setDrawerOpen(false)}
              >
                {t(key, lang)}
              </Link>
            ))}
            <div className="pt-2 border-t border-sadak-border flex gap-2 items-center">
              <button
                onClick={toggleLang}
                className="flex-1 text-xs font-medium border border-sadak-border rounded-full px-3 py-2 text-sadak-muted"
              >
                {lang === 'en' ? 'EN | नेपाली' : 'नेपाली | EN'}
              </button>

              {/* Theme toggle in mobile menu */}
              <ThemeToggle />

              {!isLoggedIn && (
                <>
                  <Link
                    to="/login"
                    className="flex-1 text-center text-sm font-medium text-sadak-text border border-sadak-border rounded-xl px-3 py-2"
                    onClick={() => setDrawerOpen(false)}
                  >
                    {t('logIn', lang)}
                  </Link>
                  <Link
                    to="/register"
                    className="flex-1 text-center bg-sadak-brand text-white text-sm font-semibold px-3 py-2 rounded-xl"
                    onClick={() => setDrawerOpen(false)}
                  >
                    {t('signUp', lang)}
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  )
}
