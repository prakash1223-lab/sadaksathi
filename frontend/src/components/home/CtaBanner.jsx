import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export default function CtaBanner({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const { isLoggedIn } = useAuth()
  const navigate = useNavigate()

  const goReport = () => navigate(isLoggedIn ? '/report/new' : '/login')

  return (
    <section className="relative overflow-hidden py-16" style={{ background: '#14532D' }}>
      {/* Mountain ridge SVG decoration */}
      <div className="absolute right-0 bottom-0 w-96 h-48 opacity-20 pointer-events-none">
        <svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <path d="M0,200 L0,120 L80,60 L160,100 L240,30 L320,80 L400,40 L400,200 Z" fill="white" />
          <path d="M0,200 L0,150 L100,90 L200,130 L300,70 L400,100 L400,200 Z" fill="white" opacity="0.5" />
        </svg>
      </div>

      <div className="max-w-6xl mx-auto px-4 relative z-10">
        <div className="max-w-xl">
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-3 font-['Plus_Jakarta_Sans']">
            {t("Seen a broken road today?", "आज बिग्रिएको सडक देख्नुभयो?")}
          </h2>
          <p className="font-['Mukta'] text-lg text-white/80 mb-6">
            एउटा फोटो, एउटा रिपोर्ट। सानो कदम, ठूलो परिवर्तन।
          </p>
          <button
            onClick={goReport}
            className="inline-flex items-center bg-[#15803D] text-white font-semibold text-sm px-6 py-3 rounded-xl min-h-[44px] hover:bg-[#1a9e4e] transition-colors"
          >
            {t('Report an issue', 'रिपोर्ट गर्नुहोस्')}
          </button>
        </div>
      </div>
    </section>
  )
}
