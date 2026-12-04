import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import { getPhotoUrl } from '../../utils/photo'
import { timeAgo } from '../../utils/time'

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

function ReportCard({ report, mode, lang }) {
  const navigate = useNavigate()
  const t = (en, ne) => lang === 'ne' ? ne : en
  const photo = getPhotoUrl(report.photo_url)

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
          className="w-full h-32 object-cover"
        />
      )}
      {!photo && (
        <div className="w-full h-32 bg-[#D1E8D5] flex items-center justify-center">
          <MapPin size={28} className="text-[#15803D] opacity-40" />
        </div>
      )}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2 mb-1">
          <p className="text-sm font-bold text-[#14532D] leading-snug">{report.damage_type}</p>
          <StatusPill status={report.status} lang={lang} />
        </div>
        <p className="text-xs text-[#4B5563] truncate mb-1">{report.address}</p>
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
    { key: 'recent',       label: t('Recent', 'हालसालैका'),      data: stats?.recent ?? [],             mode: 'recent' },
    { key: 'upvoted',      label: t('Most upvoted', 'सबैभन्दा upvoted'), data: stats?.most_upvoted_open ?? [], mode: 'upvoted' },
    { key: 'fixed',        label: t('Recently fixed', 'हालसालै समाधान'), data: stats?.recently_fixed ?? [],  mode: 'fixed' },
  ]

  const [active, setActive] = useState('recent')
  const current = tabs.find(t => t.key === active)
  const list = (current?.data ?? []).slice(0, 3)

  return (
    <div>
      <h2 className="text-xl font-bold text-[#14532D] mb-1 font-['Plus_Jakarta_Sans']">
        {t('Reports', 'रिपोर्टहरू')}
      </h2>
      <p className="text-sm text-[#4B5563] mb-4">
        {t('Pinned reports across the valley.', 'उपत्यकाभर पिन गरिएका रिपोर्टहरू।')}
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

      {/* Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {list.length === 0 ? (
          <EmptyTab lang={lang} />
        ) : (
          list.map(r => (
            <ReportCard key={r.id} report={r} mode={current.mode} lang={lang} />
          ))
        )}
      </div>
    </div>
  )
}
