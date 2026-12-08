import { useNavigate, useLocation, Link } from 'react-router-dom'
import { Home, Map, Plus, Bell, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

// Nav height must match --nav-h in index.css (64px + safe-area).
// We set an explicit h-16 (64px) so the sheet can reliably sit at bottom:var(--nav-h).
const SHOW_PATHS = ['/', '/map', '/leaderboard', '/my-reports', '/profile', '/settings']

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()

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
      isActive(path) ? 'text-[#C2410C]' : 'text-[#4B5563]'
    }`

  return (
    // h-16 = 64px — matches --nav-h in index.css.
    // z-[1100] puts the nav above Leaflet (max ~1000) and the map sheet (z-1050).
    // ring-white on the + button is visible because the nav is fully opaque (bg-white).
    <nav className="fixed bottom-0 left-0 right-0 h-16 z-[1100] bg-white border-t border-[#E4E2DD] md:hidden">
      <div className="w-full h-full flex items-center justify-around px-2">

        <Link to="/" className={itemClass('/')}>
          <Home size={20} />
          <span className="text-[10px]">Home</span>
        </Link>

        <Link to="/map" className={itemClass('/map')}>
          <Map size={20} />
          <span className="text-[10px]">Map</span>
        </Link>

        {/* Raised green "+" — sits 16px above the nav surface, ring-white for visibility */}
        <button
          onClick={() => goProtected('/report/new')}
          className="relative -top-4 w-14 h-14 rounded-full bg-[#C2410C] text-white flex items-center justify-center shadow-xl hover:bg-[#111111] transition-colors ring-4 ring-white shrink-0"
          aria-label="Report an issue"
        >
          <Plus size={24} />
        </button>

        <button
          onClick={() => goProtected('/my-reports')}
          className={itemClass('/my-reports')}
          aria-label="Alerts"
        >
          <Bell size={20} />
          <span className="text-[10px]">Alerts</span>
        </button>

        <button
          onClick={() => goProtected('/profile')}
          className={`flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors w-full h-full ${
            isActive('/profile') || isActive('/settings') ? 'text-[#C2410C]' : 'text-[#4B5563]'
          }`}
          aria-label="Profile"
        >
          <User size={20} />
          <span className="text-[10px]">Me</span>
        </button>

      </div>
    </nav>
  )
}
