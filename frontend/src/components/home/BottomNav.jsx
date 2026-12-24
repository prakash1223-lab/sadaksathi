import { useNavigate, useLocation, Link } from 'react-router-dom'
import { Home, Map, Plus, Compass, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { t } from '../../i18n'

// Nav height must match --nav-h in index.css (64px + safe-area).
// We set an explicit h-16 (64px) so the sheet can reliably sit at bottom:var(--nav-h).
const SHOW_PATHS = ['/', '/map', '/leaderboard', '/my-reports', '/profile', '/settings', '/explore']

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()
  const { lang } = useSettings()

  if (location.pathname.startsWith('/report/new')) return null
  if (!SHOW_PATHS.includes(location.pathname)) return null

  const goProtected = (dest) => {
    if (isLoggedIn) {
      navigate(dest)
    } else {
      navigate('/login', { state: { from: { pathname: dest } } })
    }
  }

  const isActive = (path) => location.pathname === path

  const itemClass = (path) =>
    `flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors w-full h-full ${
      isActive(path) ? 'text-sadak-brand' : 'text-sadak-muted'
    }`

  return (
    // h-16 = 64px — matches --nav-h in index.css.
    // z-[1100] puts the nav above Leaflet (max ~1000) and the map sheet (z-1050).
    <nav className="fixed bottom-0 left-0 right-0 h-16 z-[1100] bg-sadak-card border-t border-sadak-border md:hidden">
      <div className="w-full h-full flex items-center justify-around px-2">

        <Link to="/" className={itemClass('/')}>
          <Home size={20} />
          <span className="text-[10px]">{t('navHome', lang)}</span>
        </Link>

        <Link to="/explore" className={itemClass('/explore')}>
          <Compass size={20} />
          <span className="text-[10px]">{t('navExplore', lang)}</span>
        </Link>

        {/* Raised "+" — ring color adapts to dark mode via ring-sadak-card */}
        <button
          onClick={() => goProtected('/report/new')}
          className="relative -top-4 w-14 h-14 rounded-full bg-sadak-brand text-white flex items-center justify-center shadow-xl hover:opacity-85 transition-opacity ring-4 ring-sadak-card shrink-0"
          aria-label={t('reportAnIssue', lang)}
        >
          <Plus size={24} />
        </button>

        <Link to="/map" className={itemClass('/map')}>
          <Map size={20} />
          <span className="text-[10px]">{t('navMap', lang)}</span>
        </Link>

        <button
          onClick={() => goProtected('/profile')}
          className={`flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors w-full h-full ${
            isActive('/profile') || isActive('/settings') ? 'text-sadak-brand' : 'text-sadak-muted'
          }`}
          aria-label={t('navMe', lang)}
        >
          <User size={20} />
          <span className="text-[10px]">{t('navMe', lang)}</span>
        </button>

      </div>
    </nav>
  )
}
