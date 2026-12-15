import { useRef, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, Calendar, Clock } from 'lucide-react'
import { getPhotoUrl } from '../../utils/photo'
import { formatDate } from '../../utils/time'

function CompareSlider({ beforeUrl, afterUrl }) {
  const [pos, setPos] = useState(50)
  const containerRef = useRef(null)
  const dragging = useRef(false)

  const getPercent = (clientX) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return 50
    const p = ((clientX - rect.left) / rect.width) * 100
    return Math.min(100, Math.max(0, p))
  }

  const onPointerDown = (e) => {
    dragging.current = true
    containerRef.current?.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e) => {
    if (!dragging.current) return
    setPos(getPercent(e.clientX))
  }
  const onPointerUp = () => { dragging.current = false }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-64 md:h-80 rounded-2xl overflow-hidden select-none cursor-ew-resize"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {/* After image (full) */}
      {afterUrl ? (
        <img src={afterUrl} alt="After" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
      ) : (
        <div className="absolute inset-0 bg-[#F4ECE6]" />
      )}

      {/* Before image (clipped) */}
      <div className="absolute inset-0 overflow-hidden" style={{ width: `${pos}%` }}>
        {beforeUrl ? (
          <img
            src={beforeUrl}
            alt="Before"
            className="absolute inset-0 w-full h-full object-cover"
            style={{ width: `${10000 / pos}%`, maxWidth: 'none' }}
            draggable={false}
          />
        ) : (
          <div className="absolute inset-0 bg-[#FDE7E5]" />
        )}
      </div>

      {/* Divider */}
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg z-10"
        style={{ left: `${pos}%`, transform: 'translateX(-50%)' }}
      >
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white shadow-xl flex items-center justify-center cursor-ew-resize"
          style={{ color: '#C2410C' }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M5 8H11M5 8L7 6M5 8L7 10M11 8L9 6M11 8L9 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      {/* Labels */}
      <div className="absolute bottom-3 left-3 bg-black/50 text-white text-xs px-2 py-1 rounded-full z-10">
        Before · <span className="font-['Mukta']">पहिले</span>
      </div>
      <div className="absolute bottom-3 right-3 bg-black/50 text-white text-xs px-2 py-1 rounded-full z-10">
        After · <span className="font-['Mukta']">पछि</span>
      </div>

      {/* Accessible range input */}
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={e => setPos(Number(e.target.value))}
        className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20"
        aria-label="Drag to compare before and after"
      />
    </div>
  )
}

export default function BeforeAfter({ stats, lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const ba = stats?.before_after ?? null

  if (!ba) return null

  return (
    <section className="py-8 md:py-16 bg-white">
      <div className="max-w-6xl mx-auto px-4">
        <p className="text-xs font-semibold text-[#C2410C] uppercase tracking-widest text-center mb-2">
          {t('PROOF IT WORKS', 'प्रमाण')}
        </p>
        <h2 className="text-2xl sm:text-3xl font-bold text-[#111111] text-center mb-2 font-['Plus_Jakarta_Sans']">
          {t('Before and after, from real reports', 'वास्तविक रिपोर्टबाट पहिले र पछि')}
        </h2>
        <p className="text-sm text-[#4B5563] text-center mb-5 md:mb-10 max-w-lg mx-auto">
          {t(
            'Every fixed report keeps its before photo and the after photo from the report. Drag to compare.',
            'हरेक ठिक भएको रिपोर्टमा पहिले र पछिको फोटो राखिन्छ। तुलना गर्न तान्नुहोस्।'
          )}
        </p>

        <div className="grid md:grid-cols-2 gap-10 items-center">
          {/* Info boxes */}
          <div>
            <div className="flex flex-col gap-3 mb-6">
              <div className="flex items-center gap-3 p-4 bg-[#FAFAF8] rounded-xl border border-[#E4E2DD]">
                <MapPin size={16} className="text-[#C2410C] shrink-0" />
                <div>
                  <p className="text-xs text-[#4B5563]">{t('Location', 'स्थान')}</p>
                  <p className="text-sm font-semibold text-[#111111]">
                    {(lang === 'ne' ? ba.area_name_ne : null) || ba.area_name || ba.address || 'Kathmandu Valley'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-4 bg-[#FAFAF8] rounded-xl border border-[#E4E2DD]">
                <Calendar size={16} className="text-[#C2410C] shrink-0" />
                <div>
                  <p className="text-xs text-[#4B5563]">{t('Reported', 'रिपोर्ट गरिएको')}</p>
                  <p className="text-sm font-semibold text-[#111111]">{formatDate(ba.created_at)}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-4 bg-[#FAFAF8] rounded-xl border border-[#E4E2DD]">
                <Clock size={16} className="text-[#C2410C] shrink-0" />
                <div>
                  <p className="text-xs text-[#4B5563]">{t('Fixed in', 'समाधान भएको')}</p>
                  <p className="text-sm font-semibold text-[#111111]">
                    {ba.days_to_fix != null
                      ? `${Number(ba.days_to_fix).toFixed(1)} ${t('days', 'दिन')}`
                      : '—'}
                  </p>
                </div>
              </div>
            </div>
            <Link
              to="/map"
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#C2410C] hover:text-[#111111] transition-colors"
            >
              {t('See all fixed problems', 'सबै ठिक भएका समस्या हेर्नुहोस्')} →
            </Link>
          </div>

          {/* Slider */}
          <CompareSlider
            beforeUrl={getPhotoUrl(ba.photo_url)}
            afterUrl={getPhotoUrl(ba.after_photo_url)}
          />
        </div>
      </div>
    </section>
  )
}
