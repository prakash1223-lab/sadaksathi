import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export default function CtaBanner({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const { isLoggedIn } = useAuth()
  const navigate = useNavigate()

  const goReport = () => navigate(isLoggedIn ? '/report/new' : '/login')

  return (
    <section className="relative overflow-hidden py-8 md:py-16" style={{ background: '#111111' }}>
      {/* Layered mountain ridge — full width at the bottom, lighter than the panel */}
      <div className="absolute bottom-0 left-0 w-full overflow-hidden leading-none pointer-events-none" style={{ height: 72 }}>
        <svg viewBox="0 0 1440 72" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" className="w-full h-full">
          <path d="M0,72 L0,44 L160,16 L320,48 L480,12 L640,40 L800,8 L960,36 L1120,14 L1280,42 L1440,20 L1440,72 Z" fill="#262626" />
          <path d="M0,72 L0,54 L180,28 L360,58 L540,24 L720,52 L900,20 L1080,48 L1260,26 L1440,50 L1440,72 Z" fill="#333333" />
        </svg>
      </div>

      <div className="max-w-6xl mx-auto px-4 relative z-10">
        <div className="max-w-xl">
          <h2 className="text-3xl sm:text-4xl font-extrabold mb-3 font-['Plus_Jakarta_Sans']" style={{ color: '#D4D4D4' }}>
            {t("Seen a problem in your tole today?", "आज आफ्नो टोलमा समस्या देख्नुभयो?")}
          </h2>
          <p className="font-['Mukta'] text-lg mb-6" style={{ color: '#D4D4D4' }}>
            एउटा फोटो, एउटा रिपोर्ट। सानो कदम, ठूलो परिवर्तन।
          </p>
          <button
            onClick={goReport}
            className="inline-flex items-center bg-[#C2410C] text-white font-semibold text-sm px-6 py-3 rounded-xl min-h-[44px] hover:bg-[#9A3412] transition-colors"
          >
            {t('Report an issue', 'रिपोर्ट गर्नुहोस्')}
          </button>
        </div>
      </div>
    </section>
  )
}
