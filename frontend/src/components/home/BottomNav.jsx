import { useNavigate, useLocation, Link } from 'react-router-dom'
import { Home, Map, Plus, Bell, User } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

const SHOW_PATHS = ['/', '/map', '/leaderboard', '/my-reports', '/profile', '/settings']

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()

  if (!SHOW_PATHS.includes(location.pathname)) return null

  const goReport = (e) => {
    e.preventDefault()
    navigate(isLoggedIn ? '/report/new' : '/login')
  }

  const isActive = (path) => location.pathname === path

  const itemClass = (path) =>
    `flex flex-col items-center gap-0.5 text-xs font-medium transition-colors min-h-[44px] justify-center px-2 ${
      isActive(path) ? 'text-[#15803D]' : 'text-[#4B5563]'
    }`

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-[#E5E3DA] md:hidden">
      <div className="flex items-end justify-around px-2 pb-safe">
        <Link to="/" className={itemClass('/')}>
          <Home size={20} />
          <span className="text-[10px]">Home</span>
        </Link>

        <Link to="/map" className={itemClass('/map')}>
          <Map size={20} />
          <span className="text-[10px]">Map</span>
        </Link>

        {/* Center report button */}
        <button
          onClick={goReport}
          className="relative -top-4 w-14 h-14 rounded-full bg-[#15803D] text-white flex items-center justify-center shadow-xl hover:bg-[#14532D] transition-colors"
          aria-label="Report an issue"
        >
          <Plus size={24} />
        </button>

        <Link to="/alerts" className={itemClass('/alerts')}>
          <Bell size={20} />
          <span className="text-[10px]">Alerts</span>
        </Link>

        <Link to="/profile" className={itemClass('/profile')}>
          <User size={20} />
          <span className="text-[10px]">Profile</span>
        </Link>
      </div>
    </nav>
  )
}
