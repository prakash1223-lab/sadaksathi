import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import { getPhotoUrl } from '../../utils/photo'
import { timeAgo } from '../../utils/time'

// Human-readable damage labels — same map as Hero.jsx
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
  return raw.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

// Address fallback: area_name_ne (Nepali) > area_name > address > "Kathmandu Valley"
function formatLocation(report, lang) {
  if (lang === 'ne' && report.area_name_ne && report.area_name_ne.trim()) return report.area_name_ne.trim()
  if (report.area_name && report.area_name.trim()) return report.area_name.trim()
  if (report.address && report.address.trim()) return report.address.trim()
  return lang === 'ne' ? 'काठमाडौं उपत्यका' : 'Kathmandu Valley'
}

function StatusPill({ status, lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const map = {
    pending:     { bg: '#FDE7E5', text: '#8A1C12', en: 'Open',        ne: 'खुला' },
    in_progress: { bg: '#FFF1CC', text: '#7A5200', en: 'In progress', ne: 'प्रगतिमा' },
    fixed:       { bg: '#E3F1E6', text: '#14532D', en: 'Fixed',       ne: 'समाधान' },
  }
  const s = map[status] || map.pending
  return (
    <span
      className="text-xs font-semibold px-2 py-0.5 rounded-full"
      style={{ background: s.bg, color: s.text }}
    >
      {t(s.en, s.ne)}
    </span>
  )
}

function ReportCard({ report, mode, lang, mobilePhoto = false }) {
  const navigate = useNavigate()
  const t = (en, ne) => lang === 'ne' ? ne : en
  const photo = getPhotoUrl(report.photo_url)
  const location = formatLocation(report, lang)
  // Mobile swipe cards use slightly shorter photo to keep cards compact
  const photoClass = mobilePhoto ? 'w-full h-[120px] object-cover' : 'w-full h-32 object-cover'
  const placeholderClass = mobilePhoto ? 'w-full h-[120px]' : 'w-full h-32'

  return (
    <button
      className="w-full text-left bg-white border border-[#E5E3DA] rounded-2xl overflow-hidden hover:shadow-md transition-shadow"
      onClick={() => navigate(`/reports/${report.id}`)}
    >
      {photo && (
        <img
          src={photo}
          alt=""
          loading="lazy"
          className={photoClass}
        />
      )}
      {!photo && (
        <div className={`${placeholderClass} bg-[#D1E8D5] flex items-center justify-center`}>
          <MapPin size={28} className="text-[#15803D] opacity-40" />
        </div>
      )}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2 mb-1">
          <p className="text-sm font-bold text-[#14532D] leading-snug">
            {formatDamageType(report.damage_type, lang)}
          </p>
          <StatusPill status={report.status} lang={lang} />
        </div>
        {/* Location — truncated to 1 line */}
        <p className="text-xs text-[#4B5563] truncate mb-1">{location}</p>
        {mode === 'fixed' ? (
          <p className="text-xs text-[#15803D] font-medium">
            {report.days_to_fix != null
              ? `${t('Fixed in', 'समाधान भयो')} ${Number(report.days_to_fix).toFixed(1)}d`
              : t('Fixed', 'समाधान')}
          </p>
        ) : (
          <p className="text-xs text-[#4B5563]">{timeAgo(report.created_at)}</p>
        )}
      </div>
    </button>
  )
}

function EmptyTab({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  return (
    <div className="col-span-3 flex flex-col items-center py-10 text-[#4B5563]">
      <MapPin size={28} className="mb-2 opacity-40" />
      <p className="text-sm">{t('No reports here yet.', 'अहिलेसम्म कुनै रिपोर्ट छैन।')}</p>
    </div>
  )
}

export default function ReportTabs({ stats, lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const tabs = [
    {
      key: 'recent',
      label: t('Recent', 'हालसालैका'),
      subtitle: t('Newest reports across the valley.', 'उपत्यकाका नयाँ रिपोर्टहरू।'),
      data: stats?.recent ?? [],
      mode: 'recent',
    },
    {
      key: 'upvoted',
      label: t('Most upvoted', 'सबैभन्दा upvoted'),
      subtitle: t(
        'Open reports with the most upvotes: the roads neighbours want fixed first.',
        'सबैभन्दा बढी upvote पाएका खुला रिपोर्टहरू।'
      ),
      data: stats?.most_upvoted_open ?? [],
      mode: 'upvoted',
    },
    {
      key: 'fixed',
      label: t('Recently fixed', 'हालसालै समाधान'),
      subtitle: t('Closed with an after photo.', 'पछिको फोटोसहित बन्द गरिएका।'),
      data: stats?.recently_fixed ?? [],
      mode: 'fixed',
    },
  ]

  const [active, setActive] = useState('recent')
  const current = tabs.find(tab => tab.key === active)
  const list = (current?.data ?? []).slice(0, 3)

  return (
    <div>
      <h2 className="text-xl font-bold text-[#14532D] mb-1 font-['Plus_Jakarta_Sans']">
        {t('Reports', 'रिपोर्टहरू')}
      </h2>
      <p className="text-sm text-[#4B5563] mb-4 min-h-[2.5rem]">
        {current?.subtitle}
      </p>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-[#F7F6F1] rounded-xl mb-5 border border-[#E5E3DA]">
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActive(tab.key)}
            className="flex-1 text-xs font-semibold py-1.5 rounded-lg transition-colors min-h-[36px]"
            style={{
              background: active === tab.key ? '#15803D' : 'transparent',
              color: active === tab.key ? 'white' : '#4B5563',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Cards — horizontal swipe on mobile, 3-col grid on sm+ */}
      <div className="sm:grid sm:grid-cols-3 sm:gap-3 hidden">
        {list.length === 0 ? (
          <EmptyTab lang={lang} />
        ) : (
          list.map(r => (
            <ReportCard key={r.id} report={r} mode={current.mode} lang={lang} />
          ))
        )}
      </div>

      {/* Mobile swipe row — must stay inside its container.
          -mx-4 / px-4 pulls the scroll area edge-to-edge while
          the first card still aligns with the page gutter. */}
      <div className="sm:hidden -mx-4">
        <div
          className="flex gap-3 overflow-x-auto px-4 pb-2"
          style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch' }}
        >
          {list.length === 0 ? (
            <div className="flex flex-col items-center py-10 text-[#4B5563] w-full">
              <MapPin size={28} className="mb-2 opacity-40" />
              <p className="text-sm">{lang === 'ne' ? 'अहिलेसम्म कुनै रिपोर्ट छैन।' : 'No reports here yet.'}</p>
            </div>
          ) : (
            list.map(r => (
              <div
                key={r.id}
                className="shrink-0"
                style={{ width: '75vw', maxWidth: 280, scrollSnapAlign: 'start' }}
              >
                <ReportCard report={r} mode={current.mode} lang={lang} mobilePhoto />
              </div>
            ))
          )}
          {/* Trailing spacer so last card doesn't touch the edge */}
          <div className="shrink-0 w-4" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
