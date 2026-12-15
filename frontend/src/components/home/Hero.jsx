import { useNavigate } from 'react-router-dom'
import { MapPin, Zap, CheckCircle, ArrowRight, ThumbsUp } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getPhotoUrl } from '../../utils/photo'
import { timeAgo } from '../../utils/time'
import { STATUS_BADGE, STATUS_COLOR } from '../../constants/status'

const t = (lang, en, ne) => lang === 'ne' ? ne : en

// Best available location string: area_name_ne (when Nepali) > area_name > address > "Kathmandu Valley"
function formatLocation(report, lang) {
  if (!report) return lang === 'ne' ? 'काठमाडौं उपत्यका' : 'Kathmandu Valley'
  if (lang === 'ne' && report.area_name_ne && report.area_name_ne.trim()) return report.area_name_ne.trim()
  if (report.area_name && report.area_name.trim()) return report.area_name.trim()
  if (report.address && report.address.trim()) return report.address.trim()
  return lang === 'ne' ? 'काठमाडौं उपत्यका' : 'Kathmandu Valley'
}

// Human-readable damage type labels matching the rest of the app.
// Raw values from the API are snake_case (e.g. "road_crack"); we
// capitalise each word and strip underscores, then translate common ones.
const DAMAGE_LABELS = {
  en: {
    pothole:        'Pothole',
    road_crack:     'Road Crack',
    crack:          'Crack',
    landslide:      'Landslide',
    flooding:       'Flooding',
    road_damage:    'Road Damage',
    broken_road:    'Broken Road',
    surface_wear:   'Surface Wear',
    missing_cover:  'Missing Cover',
    debris:         'Debris',
  },
  ne: {
    pothole:        'खाल्डो',
    road_crack:     'सडक दरार',
    crack:          'दरार',
    landslide:      'पहिरो',
    flooding:       'बाढी',
    road_damage:    'सडक क्षति',
    broken_road:    'भाँचिएको सडक',
    surface_wear:   'सतह घिसाइ',
    missing_cover:  'ढक्कन हराएको',
    debris:         'मलबे',
  },
}

function formatDamageType(raw, lang) {
  if (!raw) return ''
  const key = raw.toLowerCase().replace(/\s+/g, '_')
  const labels = DAMAGE_LABELS[lang] || DAMAGE_LABELS.en
  if (labels[key]) return labels[key]
  // Fallback: capitalise words, replace underscores/hyphens with spaces
  return raw.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function StatusPill({ status, lang }) {
  const s = STATUS_BADGE[status] || STATUS_BADGE.pending
  return (
    <span
      className="text-xs font-semibold px-2 py-0.5 rounded-full"
      style={{ background: s.bg, color: s.text }}
    >
      {lang === 'ne' ? s.ne : s.en}
    </span>
  )
}

function ProgressBar({ status }) {
  const filled = status === 'pending' ? 1 : status === 'in_progress' ? 2 : 4
  return (
    <div className="flex gap-1 mt-1">
      {[0, 1, 2, 3].map(i => (
        <div
          key={i}
          className="h-1 flex-1 rounded-full"
          style={{ background: i < filled ? STATUS_COLOR.fixed : '#E4E2DD' }}
        />
      ))}
    </div>
  )
}

export default function Hero({ stats, lang }) {
  const { isLoggedIn } = useAuth()
  const navigate = useNavigate()
  const latest = stats?.latest_report ?? null

  const goReport = () => navigate(isLoggedIn ? '/report/new' : '/login')

  return (
    <section className="relative bg-[#FAFAF8] overflow-hidden">
      <div className="max-w-6xl mx-auto px-4 pt-14 pb-16 md:pb-32 grid md:grid-cols-2 gap-10 md:gap-16 items-center">
        {/* Left column */}
        <div>
          {/* Pill */}
          <div className="inline-flex items-center gap-1.5 bg-white border border-[#E4E2DD] rounded-full px-3 py-1.5 text-xs font-medium text-[#4B5563] mb-6">
            <MapPin size={12} className="text-[#C2410C]" />
            Kathmandu Valley · <span className="font-['Mukta']">काठमाडौं उपत्यका</span>
          </div>

          {/* H1 — no extra spacing before periods */}
          <h1 className="text-4xl sm:text-5xl font-extrabold text-[#111111] leading-tight mb-3 font-['Plus_Jakarta_Sans'] tracking-tight">
            Report it.<br />
            Track it.<br />
            See it{' '}
            <span className="relative inline-block" style={{ color: '#C2410C' }}>
              fixed.
              <span
                className="absolute left-0 w-full"
                style={{
                  height: 3,
                  background: '#E8590C',
                  borderRadius: 2,
                  bottom: '-2px',
                  display: 'block',
                }}
              />
            </span>
          </h1>

          {/* Nepali subtitle */}
          <p className="font-['Mukta'] text-base text-[#4B5563] mb-3">
            टोलका समस्या रिपोर्ट गर्नुहोस्, छिमेकीसँग छलफल गर्नुहोस्, समाधान हेर्नुहोस्।
          </p>

          {/* Brand tagline */}
          <p className="text-sm text-[#4B5563] mb-3">
            {t(lang, 'Our tole, our voice', 'हाम्रो टोल, हाम्रो आवाज')}
          </p>

          {/* Description */}
          <p className="text-[#4B5563] text-sm leading-relaxed mb-7 max-w-md">
            {t(lang,
              "Report a problem in your tole with a photo, or ask your neighbours for advice. GPS pins the spot, and you follow it until it's fixed.",
              'आफ्नो टोलको समस्याको फोटो खिचेर रिपोर्ट गर्नुहोस्, वा छिमेकीसँग सुझाव माग्नुहोस्। GPS ले स्थान देखाउँछ, र ठिक नभएसम्म तपाईं पछ्याउन सक्नुहुन्छ।'
            )}
          </p>

          {/* Buttons */}
          <div className="flex flex-wrap gap-3 mb-5">
            <button
              onClick={goReport}
              className="inline-flex items-center gap-2 bg-[#C2410C] text-white font-semibold px-5 py-3 rounded-xl text-sm min-h-[44px] hover:bg-[#111111] transition-colors"
            >
              {t(lang, 'Report an issue', 'रिपोर्ट गर्नुहोस्')}
              <ArrowRight size={15} />
            </button>
            <button
              onClick={() => navigate('/map')}
              className="inline-flex items-center gap-2 border border-[#C2410C] text-[#C2410C] font-semibold px-5 py-3 rounded-xl text-sm min-h-[44px] hover:bg-[#C2410C]/5 transition-colors"
            >
              {t(lang, 'Explore the map', 'नक्सा हेर्नुहोस्')}
            </button>
          </div>

          {/* Trust row — tighter margin so stats strip feels closer */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#4B5563]">
            {[
              t(lang, 'Free, no ads', 'निःशुल्क, विज्ञापन छैन'),
              t(lang, 'Hidden location data removed from photos', 'फोटोबाट लोकेशन डेटा हटाइन्छ'),
              'नेपाली र English',
            ].map(item => (
              <span key={item} className="flex items-center gap-1">
                <CheckCircle size={12} className="text-[#C2410C] shrink-0" />
                {item}
              </span>
            ))}
          </div>
        </div>

        {/* Right column */}
        <div className="relative flex items-center justify-center">
          <div className="relative w-full max-w-sm mx-auto">
            {/* Hero image */}
            <img
              src="/hero-kathmandu.webp"
              alt="Kathmandu road"
              loading="lazy"
              className="w-full h-72 md:h-80 object-cover rounded-3xl"
              onError={e => {
                e.currentTarget.style.display = 'none'
                e.currentTarget.nextSibling.style.display = 'flex'
              }}
            />
            {/* Fallback placeholder */}
            <div
              className="w-full h-72 md:h-80 rounded-3xl hidden items-center justify-center"
              style={{ background: '#F4ECE6', display: 'none' }}
            >
              <MapPin size={48} className="text-[#C2410C] opacity-40" />
            </div>

            {/* Floating card: AI suggestion (top right)
                On mobile: positioned inside the photo (right-2 top-2).
                On md+: overhangs outside (-top-4 -right-4). */}
            {latest && (
              <div className="absolute top-2 right-2 md:-top-4 md:-right-4 bg-white border border-[#E4E2DD] rounded-2xl shadow-lg px-3 py-2.5 max-w-[150px]">
                <div className="flex items-center gap-1.5 mb-1">
                  <Zap size={12} className="text-[#E8590C]" />
                  <span className="text-xs font-semibold text-[#111111]">AI suggests:</span>
                </div>
                <span className="text-xs text-[#4B5563]">{formatDamageType(latest.damage_type, lang)}</span>
              </div>
            )}

            {/* Floating card: Latest report (bottom left)
                On mobile: inside the photo (left-2 bottom-2), full width of photo minus margins.
                On md+: overhangs outside with fixed 330px width. */}
            {latest && (
              <div
                className="absolute bottom-2 left-2 right-2 md:bottom-auto md:-bottom-4 md:-left-4 md:right-auto bg-white border border-[#E4E2DD] rounded-2xl shadow-lg p-3"
                style={{ maxWidth: 330 }}
              >
                {/* Top row: photo + text + status pill */}
                <div className="flex items-start gap-2.5 mb-2">
                  {/* 64px photo */}
                  {getPhotoUrl(latest.photo_url) ? (
                    <img
                      src={getPhotoUrl(latest.photo_url)}
                      alt=""
                      className="w-16 h-16 rounded-xl object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-[#F4ECE6] shrink-0" />
                  )}
                  {/* Text block */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-1 mb-0.5">
                      <p className="text-sm font-bold text-[#111111] leading-snug truncate">
                        {formatDamageType(latest.damage_type, lang)}
                      </p>
                      <StatusPill status={latest.status} lang={lang} />
                    </div>
                    <p className="text-xs text-[#4B5563] truncate mb-1">{formatLocation(latest, lang)}</p>
                    <p className="text-xs text-[#4B5563] flex items-center gap-1.5">
                      {timeAgo(latest.created_at)}
                      <span className="text-[#E4E2DD]">·</span>
                      <ThumbsUp size={10} className="shrink-0" />
                      {latest.upvotes}
                    </p>
                  </div>
                </div>
                {/* 4-segment progress bar */}
                <ProgressBar status={latest.status} />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mountain ridge SVG — stays at absolute bottom so stats strip overlaps */}
      <div className="absolute bottom-0 left-0 w-full overflow-hidden leading-none pointer-events-none" style={{ height: 80 }}>
        <svg viewBox="0 0 1440 80" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" className="w-full h-full">
          <path d="M0,80 L0,50 L180,20 L360,55 L540,15 L720,45 L900,10 L1080,40 L1260,18 L1440,50 L1440,80 Z" fill="#E4D9CE" />
          <path d="M0,80 L0,60 L200,35 L400,65 L600,30 L800,60 L1000,25 L1200,55 L1440,35 L1440,80 Z" fill="#F4ECE6" />
        </svg>
      </div>
    </section>
  )
}
