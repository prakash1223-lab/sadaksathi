import { useEffect, useRef, useState } from 'react'
import { FileText, CheckCircle, Users, Clock, RefreshCw } from 'lucide-react'

function useCountUp(target, duration = 1800) {
  const [val, setVal] = useState(0)
  const started = useRef(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!target) return
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !started.current) {
          started.current = true
          const step = Math.ceil(target / (duration / 30))
          const timer = setInterval(() => {
            setVal(v => {
              if (v + step >= target) { clearInterval(timer); return target }
              return v + step
            })
          }, 30)
        }
      },
      { threshold: 0.3 }
    )
    if (ref.current) obs.observe(ref.current)
    return () => obs.disconnect()
  }, [target, duration])
  return [val, ref]
}

function StatItem({ icon: Icon, value, label }) {
  const [count, ref] = useCountUp(typeof value === 'number' ? value : 0)
  return (
    <div ref={ref} className="flex flex-col items-center text-center px-4 py-2">
      <span className="w-10 h-10 rounded-full bg-[#F4ECE6] flex items-center justify-center mb-2">
        <Icon size={18} className="text-[#C2410C]" />
      </span>
      <span className="text-2xl font-extrabold text-[#111111] font-['Plus_Jakarta_Sans']">
        {typeof value === 'number' ? count.toLocaleString() : value}
      </span>
      <span className="text-xs text-[#4B5563] mt-0.5">{label}</span>
    </div>
  )
}

function SkeletonItem() {
  return (
    <div className="flex flex-col items-center px-4 py-2 animate-pulse">
      <div className="w-10 h-10 rounded-full bg-[#E4E2DD] mb-2" />
      <div className="h-7 w-16 rounded bg-[#E4E2DD] mb-1" />
      <div className="h-3 w-20 rounded bg-[#E4E2DD]" />
    </div>
  )
}

export default function StatsStrip({ stats, loading, error, onRetry, lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en

  const avgDays = stats?.avg_days_to_fix != null
    ? `${Number(stats.avg_days_to_fix).toFixed(1)} ${t('days', 'दिन')}`
    : '—'

  return (
    <div className="-mt-12 relative z-10 mx-4 md:mx-auto max-w-4xl">
      <div className="bg-white border border-[#E4E2DD] rounded-2xl shadow-md px-2 py-4">
        {error ? (
          <div className="text-center py-4">
            <p className="text-sm text-[#4B5563] mb-3">
              {t('Could not load stats.', 'तथ्याङ्क लोड गर्न सकिएन।')}
            </p>
            <button
              onClick={onRetry}
              className="inline-flex items-center gap-2 bg-[#C2410C] text-white text-sm font-semibold px-4 py-2 rounded-xl min-h-[44px] hover:bg-[#111111] transition-colors"
            >
              <RefreshCw size={14} />
              {t('Retry', 'पुनः प्रयास')}
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 divide-[#E4E2DD]">
              {loading ? (
                [0, 1, 2, 3].map(i => <SkeletonItem key={i} />)
              ) : (
                <>
                  <StatItem icon={FileText}    value={stats?.total_reports ?? 0}  label={t('Reports submitted', 'रिपोर्टहरू')} />
                  <StatItem icon={CheckCircle} value={stats?.fixed_reports ?? 0}  label={t('Problems fixed', 'समस्या ठिक')} />
                  <StatItem icon={Users}       value={stats?.active_citizens ?? 0} label={t('Active citizens', 'सक्रिय नागरिक')} />
                  <StatItem icon={Clock}       value={avgDays}                     label={t('Avg time to fix', 'औसत समय')} />
                </>
              )}
            </div>
            <p className="text-center text-xs text-[#4B5563] mt-3">
              {t('Live from the database.', 'डेटाबेसबाट प्रत्यक्ष।')}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
