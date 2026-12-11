import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useLang, tr } from './i18n'

/**
 * Report wizard (v2) — Step 3: placeholder until location step is built.
 */
export default function Step3Placeholder() {
  const navigate = useNavigate()
  const lang = useLang()
  const t = (key) => tr(key, lang)

  return (
    <div
      className="min-h-screen bg-sadak-bg flex flex-col"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {/* Custom header */}
      <header className="sticky top-0 z-30 bg-sadak-card/95 backdrop-blur border-b border-sadak-border">
        <div className="relative flex items-center justify-between px-4 py-3 min-h-[44px]">
          <button
            onClick={() => navigate('/report/new/details')}
            aria-label="Back"
            className="w-11 h-11 -ml-1 flex items-center justify-center rounded-full text-sadak-muted active:bg-sadak-bg transition-colors"
          >
            <ArrowLeft size={22} />
          </button>
          <h2 className="absolute left-1/2 -translate-x-1/2 text-sm font-semibold text-sadak-text">
            {t('reportAnIssue')}
          </h2>
          <span className="text-sm font-medium text-sadak-muted">3/4</span>
        </div>
        {/* 4-segment progress bar: 3 green */}
        <div className="flex gap-1.5 px-4 pb-3">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full ${s <= 3 ? 'bg-sadak-brand' : 'bg-sadak-border'}`}
            />
          ))}
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 w-full max-w-[640px] mx-auto px-4 flex items-center justify-center">
        <p className="text-sadak-muted text-base font-medium">{t('step3ComingNext')}</p>
      </main>
    </div>
  )
}
