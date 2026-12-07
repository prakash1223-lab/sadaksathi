import { useEffect, useState, Suspense, lazy } from 'react'
import { useNavigate } from 'react-router-dom'
import { getReports } from '../../api/reports'
import { STATUS_COLOR, STATUS_BADGE } from '../../constants/status'

// Lazy-load react-leaflet components
const MapLayer = lazy(() => import('./MapLayer'))

// Pin colors — status, never brand
const STATUS_COLORS = {
  pending:     STATUS_COLOR.pending,
  in_progress: STATUS_COLOR.in_progress,
  fixed:       STATUS_COLOR.fixed,
}

const DOT_COLORS = {
  pending:     STATUS_COLOR.pending,
  in_progress: STATUS_COLOR.in_progress,
  fixed:       STATUS_COLOR.fixed,
}

function Legend({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const items = [
    { key: 'pending',     label: t('Open', 'खुला'),           bg: STATUS_BADGE.pending.bg,     text: STATUS_BADGE.pending.text },
    { key: 'in_progress', label: t('In progress', 'प्रगतिमा'), bg: STATUS_BADGE.in_progress.bg, text: STATUS_BADGE.in_progress.text },
    { key: 'fixed',       label: t('Fixed', 'समाधान'),        bg: STATUS_BADGE.fixed.bg,       text: STATUS_BADGE.fixed.text },
  ]
  return (
    <div className="flex gap-2 flex-wrap">
      {items.map(item => (
        <span
          key={item.key}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
          style={{ background: item.bg, color: item.text }}
        >
          <span
            className="inline-block rounded-full shrink-0"
            style={{ width: 10, height: 10, background: DOT_COLORS[item.key] }}
          />
          {item.label}
        </span>
      ))}
    </div>
  )
}

export default function MapPreview({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const navigate = useNavigate()
  const [pins, setPins] = useState([])

  useEffect(() => {
    getReports({ limit: 50 })
      .then(r => setPins(r.data || []))
      .catch(() => {})
  }, [])

  return (
    <section className="py-8 md:py-16 bg-[#FAFAF8]">
      <div className="max-w-6xl mx-auto px-4">
        <p className="text-xs font-semibold text-[#C2410C] uppercase tracking-widest text-center mb-2">
          {t('LIVE MAP', 'प्रत्यक्ष नक्सा')}
        </p>
        <h2 className="text-2xl sm:text-3xl font-bold text-[#111111] text-center mb-2 font-['Plus_Jakarta_Sans']">
          {t("See what's broken near you", 'तपाईंको नजिक के बिग्रेको छ')}
        </h2>
        <p className="text-sm text-[#4B5563] text-center mb-6 max-w-lg mx-auto">
          {t(
            'Pins, heatmap and clusters across the valley. Filter by damage type and status.',
            'उपत्यकाभर पिन, हिटम्याप र क्लस्टर। क्षतिको प्रकार र स्थितिद्वारा फिल्टर गर्नुहोस्।'
          )}
        </p>

        <div className="rounded-2xl overflow-hidden border border-[#E4E2DD] shadow-sm mb-4" style={{ height: 340 }}>
          <Suspense fallback={
            <div className="w-full h-full bg-[#F4ECE6] flex items-center justify-center">
              <span className="text-[#4B5563] text-sm">{t('Loading map…', 'नक्सा लोड हुँदैछ…')}</span>
            </div>
          }>
            <MapLayer pins={pins} statusColors={STATUS_COLORS} />
          </Suspense>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <Legend lang={lang} />
          <button
            onClick={() => navigate('/map')}
            className="inline-flex items-center bg-[#C2410C] text-white font-semibold text-sm px-5 py-3 rounded-xl min-h-[44px] hover:bg-[#111111] transition-colors"
          >
            {t('Open the map', 'नक्सा खोल्नुहोस्')}
          </button>
        </div>
      </div>
    </section>
  )
}
