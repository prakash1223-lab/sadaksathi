import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mountain, Bell, Menu, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'

export default function Header({ onLangChange, activeNav }) {
  const { isLoggedIn, user } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

  const [lang, setLang] = useState(
    () => localStorage.getItem('sadak_lang') || settings?.account?.language || 'en'
  )

  const toggleLang = () => {
    const next = lang === 'en' ? 'ne' : 'en'
    setLang(next)
    localStorage.setItem('sadak_lang', next)
    if (onLangChange) onLangChange(next)
  }

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : '?'

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-[#E5E3DA]">
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2 shrink-0">
          <span className="w-8 h-8 rounded-lg bg-[#15803D] flex items-center justify-center">
            <Mountain size={16} className="text-white" />
          </span>
          <span className="font-bold text-[#14532D] text-sm leading-tight">
            SadakSathi{' '}
            <span className="font-['Mukta'] text-[#4B5563] font-normal">सडक साथी</span>
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-6 text-sm text-[#17231C]">
          <Link to="/" className={`hover:text-[#15803D] transition-colors font-medium ${activeNav === 'home' ? 'text-[#15803D] font-bold' : ''}`}>Home</Link>
          <Link to="/map" className={`hover:text-[#15803D] transition-colors ${activeNav === 'map' ? 'text-[#15803D] font-bold' : ''}`}>Map</Link>
          <Link to="/leaderboard" className={`hover:text-[#15803D] transition-colors ${activeNav === 'leaderboard' ? 'text-[#15803D] font-bold' : ''}`}>Leaderboard</Link>
          <a href="#how" className={`hover:text-[#15803D] transition-colors ${activeNav === 'how' ? 'text-[#15803D] font-bold' : ''}`}>How it works</a>
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-2">
          {/* Language toggle */}
          <button
            onClick={toggleLang}
            className="hidden sm:inline-flex items-center text-xs font-medium border border-[#E5E3DA] rounded-full px-3 py-1.5 text-[#4B5563] hover:border-[#15803D] hover:text-[#15803D] transition-colors min-h-[36px]"
          >
            {lang === 'en' ? (
              <span>EN <span className="text-[#E0A100]">|</span> <span className="font-['Mukta']">नेपाली</span></span>
            ) : (
              <span><span className="font-['Mukta']">नेपाली</span> <span className="text-[#E0A100]">|</span> EN</span>
            )}
          </button>

          {isLoggedIn ? (
            <>
              <button className="w-9 h-9 flex items-center justify-center rounded-full border border-[#E5E3DA] text-[#4B5563] hover:text-[#15803D] transition-colors min-h-[44px] min-w-[44px]">
                <Bell size={16} />
              </button>
              <button
                onClick={() => navigate('/profile')}
                className="w-9 h-9 rounded-full bg-[#15803D] text-white text-xs font-bold flex items-center justify-center min-h-[44px] min-w-[44px]"
              >
                {initials}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="hidden sm:inline-flex items-center text-sm font-medium text-[#17231C] hover:text-[#15803D] px-3 py-2 min-h-[44px] transition-colors"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="hidden sm:inline-flex items-center bg-[#15803D] text-white text-sm font-semibold px-4 py-2 rounded-xl min-h-[44px] hover:bg-[#14532D] transition-colors"
              >
                Sign up
              </Link>
            </>
          )}

          {/* Mobile menu toggle */}
          <button
            className="md:hidden w-9 h-9 flex items-center justify-center text-[#4B5563] min-h-[44px] min-w-[44px]"
            onClick={() => setMenuOpen(o => !o)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* Mobile dropdown */}
      {menuOpen && (
        <div className="md:hidden border-t border-[#E5E3DA] bg-white px-4 pb-4 pt-2 flex flex-col gap-1">
          <Link to="/" className="py-2.5 text-sm font-medium text-[#17231C]" onClick={() => setMenuOpen(false)}>Home</Link>
          <Link to="/map" className="py-2.5 text-sm text-[#17231C]" onClick={() => setMenuOpen(false)}>Map</Link>
          <Link to="/leaderboard" className="py-2.5 text-sm text-[#17231C]" onClick={() => setMenuOpen(false)}>Leaderboard</Link>
          <a href="#how" className="py-2.5 text-sm text-[#17231C]" onClick={() => setMenuOpen(false)}>How it works</a>
          <div className="pt-2 border-t border-[#E5E3DA] flex gap-2">
            <button onClick={toggleLang} className="flex-1 text-xs font-medium border border-[#E5E3DA] rounded-full px-3 py-2 text-[#4B5563]">
              {lang === 'en' ? 'EN | नेपाली' : 'नेपाली | EN'}
            </button>
            {!isLoggedIn && (
              <>
                <Link to="/login" className="flex-1 text-center text-sm font-medium text-[#17231C] border border-[#E5E3DA] rounded-xl px-3 py-2" onClick={() => setMenuOpen(false)}>Log in</Link>
                <Link to="/register" className="flex-1 text-center bg-[#15803D] text-white text-sm font-semibold px-3 py-2 rounded-xl" onClick={() => setMenuOpen(false)}>Sign up</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
