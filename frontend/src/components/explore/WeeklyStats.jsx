import { useState, useEffect } from 'react'
import { getWeeklyCounts } from '../../api/explore'
import { t } from '../../i18n'

/**
 * WeeklyStats — right-column panel for the desktop explore layout.
 * Props: { lang }
 */
export default function WeeklyStats({ lang = 'en' }) {
  const [counts, setCounts] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    getWeeklyCounts()
      .then((res) => setCounts(res.data))
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="bg-white rounded-2xl border border-[#E4E2DD] shadow-sm p-5">
      <h2 className="font-bold text-[#111111] text-sm mb-4">
        {t('reportedThisWeek', lang)}
      </h2>

      {loading && (
        <p className="text-xs text-[#4B5563]">{t('loading', lang)}</p>
      )}

      {error && (
        <p className="text-xs text-[#4B5563]">{t('connectionError', lang)}</p>
      )}

      {counts && (
        <div className="flex gap-2 mb-4">
          <div className="flex-1 rounded-xl p-3 text-center" style={{ background: '#FDE7E5' }}>
            <span className="block text-lg font-bold" style={{ color: '#B42318' }}>{counts.open}</span>
            <span className="block text-xs mt-0.5" style={{ color: '#B42318' }}>{t('open', lang)}</span>
          </div>
          <div className="flex-1 rounded-xl p-3 text-center" style={{ background: '#FFF1CC' }}>
            <span className="block text-lg font-bold" style={{ color: '#7A5200' }}>{counts.in_progress}</span>
            <span className="block text-xs mt-0.5" style={{ color: '#7A5200' }}>{t('inProgress', lang)}</span>
          </div>
          <div className="flex-1 rounded-xl p-3 text-center" style={{ background: '#F0FDF4' }}>
            <span className="block text-lg font-bold" style={{ color: '#15803D' }}>{counts.fixed}</span>
            <span className="block text-xs mt-0.5" style={{ color: '#15803D' }}>{t('fixed', lang)}</span>
          </div>
        </div>
      )}

      <p className="text-xs text-[#4B5563] leading-relaxed border-t border-[#E4E2DD] pt-3 mt-3">
        {t('disclaimerText', lang)}
      </p>
    </div>
  )
}
