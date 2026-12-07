import { useNavigate, useLocation, Link } from 'react-router-dom'
import { Home, Map, Plus, Bell, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

// Only show on these routes. Excludes /login, /register, /admin,
// /report/legacy, /reports/:id — those pages have their own full layouts.
// The /report/new wizard is also full-screen, so it hides the nav on
// every wizard path.
const SHOW_PATHS = ['/', '/map', '/leaderboard', '/my-reports', '/profile', '/settings']

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()

  // New report wizard — never show the bottom nav inside it
  if (location.pathname.startsWith('/report/new')) return null

  if (!SHOW_PATHS.includes(location.pathname)) return null

  // For protected destinations, redirect logged-out users to /login
  // and pass the intended destination in state so Login can redirect back.
  const goProtected = (dest) => {
    if (isLoggedIn) {
      navigate(dest)
    } else {
      navigate('/login', { state: { from: { pathname: dest } } })
    }
  }

  const isActive = (path) => location.pathname === path

  const itemClass = (path) =>
    `flex flex-col items-center gap-0.5 text-xs font-medium transition-colors min-h-[44px] justify-center px-2 ${
      isActive(path) ? 'text-[#15803D]' : 'text-[#4B5563]'
    }`

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-[1100] bg-white border-t border-[#E5E3DA] md:hidden"
    >
      <div className="w-full flex items-end justify-around px-2 pb-safe overflow-hidden">
        {/* Home — public */}
        <Link to="/" className={itemClass('/')}>
          <Home size={20} />
          <span className="text-[10px]">Home</span>
        </Link>

        {/* Map — public */}
        <Link to="/map" className={itemClass('/map')}>
          <Map size={20} />
          <span className="text-[10px]">Map</span>
        </Link>

        {/* Report — protected; raised center button */}
        <button
          onClick={() => goProtected('/report/new')}
          className="relative -top-4 w-14 h-14 rounded-full bg-[#15803D] text-white flex items-center justify-center shadow-xl hover:bg-[#14532D] transition-colors ring-4 ring-white"
          aria-label="Report an issue"
        >
          <Plus size={24} />
        </button>

        {/* Alerts — no dedicated route yet; protected, goes to /my-reports
            (the closest existing page with notification-like content).
            Update this to the real notifications path when that page ships. */}
        <button
          onClick={() => goProtected('/my-reports')}
          className={itemClass('/my-reports')}
          aria-label="Alerts"
        >
          <Bell size={20} />
          <span className="text-[10px]">Alerts</span>
        </button>

        {/* Profile — protected */}
        <button
          onClick={() => goProtected('/profile')}
          className={itemClass('/profile')}
          aria-label="Profile"
        >
          <User size={20} />
          <span className="text-[10px]">Profile</span>
        </button>
      </div>
    </nav>
  )
}
