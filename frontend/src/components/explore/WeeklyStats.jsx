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
    <div className="bg-sadak-card rounded-2xl border border-sadak-border shadow-sm p-5">
      <h2 className="font-bold text-sadak-text text-sm mb-4">
        {t('reportedThisWeek', lang)}
      </h2>

      {loading && (
        <p className="text-xs text-sadak-muted">{t('loading', lang)}</p>
      )}

      {error && (
        <p className="text-xs text-sadak-muted">{t('connectionError', lang)}</p>
      )}

      {counts && (
        <div className="flex gap-2 mb-4">
          <div className="flex-1 rounded-xl p-3 text-center"
            style={{ background: 'var(--color-status-open-bg, #FDE7E5)' }}>
            <span className="block text-lg font-bold"
              style={{ color: 'var(--color-status-open, #B42318)' }}>{counts.open}</span>
            <span className="block text-xs mt-0.5"
              style={{ color: 'var(--color-status-open, #B42318)' }}>{t('open', lang)}</span>
          </div>
          <div className="flex-1 rounded-xl p-3 text-center"
            style={{ background: 'var(--color-status-progress-bg, #FFF1CC)' }}>
            <span className="block text-lg font-bold"
              style={{ color: 'var(--color-status-progress-text, #7A5200)' }}>{counts.in_progress}</span>
            <span className="block text-xs mt-0.5"
              style={{ color: 'var(--color-status-progress-text, #7A5200)' }}>{t('inProgress', lang)}</span>
          </div>
          <div className="flex-1 rounded-xl p-3 text-center"
            style={{ background: 'var(--color-status-fixed-bg, #F0FDF4)' }}>
            <span className="block text-lg font-bold"
              style={{ color: 'var(--color-status-fixed, #15803D)' }}>{counts.fixed}</span>
            <span className="block text-xs mt-0.5"
              style={{ color: 'var(--color-status-fixed, #15803D)' }}>{t('fixed', lang)}</span>
          </div>
        </div>
      )}

      <p className="text-xs text-sadak-muted leading-relaxed border-t border-sadak-border pt-3 mt-3">
        {t('disclaimerText', lang)}
      </p>
    </div>
  )
}
