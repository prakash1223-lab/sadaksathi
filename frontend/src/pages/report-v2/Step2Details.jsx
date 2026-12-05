import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, X, Sparkles, AlertTriangle } from 'lucide-react'
import { Construction, Lightbulb, ShieldAlert, Trash2, Leaf } from 'lucide-react'
import { useReportWizard } from '../../contexts/ReportWizardContext'
import { describeReport } from '../../api/reports'
import { CATEGORIES } from '../../constants/categories'
import { useLang, tr } from './i18n'
import DiscardDialog from './DiscardDialog'

/**
 * Report wizard (v2) — Step 2: Category + Details.
 *
 * Uses ReportWizardContext to read AI suggestions from step 1
 * and persist the user's choices for step 3+.
 */

const ICON_MAP = {
  roads: Construction,
  streetlights_property: Lightbulb,
  public_safety: ShieldAlert,
  garbage: Trash2,
  environment: Leaf,
}

const AFFECTED_OPTIONS = [
  { key: 'motorbikes', enKey: 'affectedMotorbikes' },
  { key: 'pedestrians', enKey: 'affectedPedestrians' },
  { key: 'vehicles', enKey: 'affectedVehicles' },
  { key: 'cyclists', enKey: 'affectedCyclists' },
  { key: 'school_area', enKey: 'affectedSchoolArea' },
  { key: 'public_transport', enKey: 'affectedPublicTransport' },
]

const SEVERITY_OPTIONS = [
  { key: 'minor', labelKey: 'severityMinor' },
  { key: 'serious', labelKey: 'severitySerious' },
  { key: 'dangerous', labelKey: 'severityDangerous' },
]

const CATEGORY_KEYS = Object.keys(CATEGORIES)

export default function Step2Details() {
  const navigate = useNavigate()
  const lang = useLang()
  const t = (key) => tr(key, lang)

  const {
    photos,
    aiResult,
    selectedCategory,
    selectedSubcategory,
    severity,
    description,
    affected,
    setCategory,
    setSubcategory,
    setSeverity,
    setDescription,
    setAffected,
    resetWizard,
  } = useReportWizard()

  const [showDiscard, setShowDiscard] = useState(false)
  const [describeLoading, setDescribeLoading] = useState(false)
  const [describeError, setDescribeError] = useState(null)
  const [retryAfter, setRetryAfter] = useState(null)

  // Countdown so the disabled state is re-evaluated after retryAfter expires
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!retryAfter) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [retryAfter])

  const describeButtonDisabled = describeLoading || (retryAfter && now < retryAfter)

  // Pre-select AI suggestions on first mount only.
  const initialisedRef = useRef(false)
  useEffect(() => {
    if (initialisedRef.current) return
    initialisedRef.current = true
    if (!aiResult) return

    const aiCat = aiResult.category
    if (aiCat && CATEGORY_KEYS.includes(aiCat)) {
      if (!selectedCategory) {
        setCategory(aiCat)
        const aiSub = aiResult.subcategory
        const validSubs = CATEGORIES[aiCat].subtypes.map((s) => s.key)
        if (aiSub && validSubs.includes(aiSub) && !selectedSubcategory) {
          setSubcategory(aiSub)
        }
      }
    }

    if (aiResult.description && !description) {
      setDescription(aiResult.description)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCategoryClick = (catKey) => {
    setCategory(catKey)
  }

  const handleSubcategoryClick = (subKey) => {
    setSubcategory(subKey)
  }

  const handleSeverityClick = (sev) => {
    setSeverity(sev)
  }

  const toggleAffected = (key) => {
    if (affected.includes(key)) {
      setAffected(affected.filter((k) => k !== key))
    } else {
      setAffected([...affected, key])
    }
  }

  const handleHelpMeWrite = async () => {
    if (!selectedCategory || !selectedSubcategory || !severity) return
    setDescribeLoading(true)
    setDescribeError(null)
    try {
      const res = await describeReport({
        category: selectedCategory,
        subcategory: selectedSubcategory,
        severity,
        user_text: description || undefined,
        language: lang === 'ne' ? 'np' : 'en',
      })
      if (res.data?.description) {
        setDescription(res.data.description)
      } else {
        setDescribeError(t('describeError'))
      }
    } catch (err) {
      if (err?.response?.status === 429) {
        setRetryAfter(Date.now() + 120000)
        setDescribeError(t('tooManyTries'))
      } else {
        setDescribeError(t('describeError'))
      }
    } finally {
      setDescribeLoading(false)
    }
  }

  const onXClick = () => {
    if (photos.length > 0) setShowDiscard(true)
    else navigate('/')
  }

  const discardAll = () => {
    setShowDiscard(false)
    resetWizard()
    navigate('/')
  }

  const canProceed = selectedCategory && selectedSubcategory && severity

  const catKeys = CATEGORY_KEYS

  return (
    <div
      className="min-h-screen bg-sadak-bg flex flex-col"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {/* Custom header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-sadak-card">
        <div className="relative flex items-center justify-between px-4 py-3 min-h-[44px]">
          <button
            onClick={() => navigate('/report/v2')}
            aria-label="Back"
            className="w-11 h-11 -ml-1 flex items-center justify-center rounded-full text-sadak-muted active:bg-sadak-bg transition-colors"
          >
            <ArrowLeft size={22} />
          </button>
          <h2 className="absolute left-1/2 -translate-x-1/2 text-sm font-semibold text-sadak-text">
            {t('reportAnIssue')}
          </h2>
          <button
            onClick={onXClick}
            aria-label={t('discardReport')}
            className="w-11 h-11 -mr-1 flex items-center justify-center rounded-full text-sadak-muted active:bg-sadak-bg transition-colors"
          >
            <X size={22} />
          </button>
        </div>
        {/* 4-segment progress bar: 2 green */}
        <div className="flex gap-1.5 px-4 pb-3">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full ${s <= 2 ? 'bg-sadak-green' : 'bg-sadak-card'}`}
            />
          ))}
        </div>
        <div className="absolute top-3 right-14 text-sm font-medium text-sadak-muted pointer-events-none">
          2/4
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 w-full max-w-[640px] mx-auto px-4 pt-6 pb-32 space-y-8">

        {/* SECTION: Category */}
        <section>
          <h2 className="text-base font-bold text-sadak-text mb-3">{t('category')}</h2>
          <div className="grid grid-cols-3 gap-3">
            {catKeys.slice(0, 3).map((catKey) => {
              const cat = CATEGORIES[catKey]
              const Icon = ICON_MAP[catKey]
              const label = lang === 'ne' ? cat.labelNp : cat.labelEn
              const selected = selectedCategory === catKey
              return (
                <button
                  key={catKey}
                  onClick={() => handleCategoryClick(catKey)}
                  className={`flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border-2 min-h-[80px] transition-colors active:scale-95
                    ${selected
                      ? 'border-sadak-green bg-sadak-green/10 text-sadak-green'
                      : 'border-sadak-card bg-white text-sadak-text'}`}
                >
                  {Icon && <Icon size={22} className={selected ? 'text-sadak-green' : 'text-sadak-muted'} />}
                  <span className="text-xs font-semibold text-center leading-tight">{label}</span>
                </button>
              )
            })}
            {/* Last row: 2 tiles centered */}
            <div className="col-span-3 flex gap-3 justify-center">
              {catKeys.slice(3).map((catKey) => {
                const cat = CATEGORIES[catKey]
                const Icon = ICON_MAP[catKey]
                const label = lang === 'ne' ? cat.labelNp : cat.labelEn
                const selected = selectedCategory === catKey
                return (
                  <button
                    key={catKey}
                    onClick={() => handleCategoryClick(catKey)}
                    className={`flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border-2 min-h-[80px] w-[calc(33.33%-6px)] transition-colors active:scale-95
                      ${selected
                        ? 'border-sadak-green bg-sadak-green/10 text-sadak-green'
                        : 'border-sadak-card bg-white text-sadak-text'}`}
                  >
                    {Icon && <Icon size={22} className={selected ? 'text-sadak-green' : 'text-sadak-muted'} />}
                    <span className="text-xs font-semibold text-center leading-tight">{label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* SECTION: What exactly? */}
        {selectedCategory && (
          <section>
            <h2 className="text-base font-bold text-sadak-text mb-3">{t('whatExactly')}</h2>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES[selectedCategory].subtypes.map((sub) => {
                const label = lang === 'ne' ? sub.labelNp : sub.labelEn
                const selected = selectedSubcategory === sub.key
                return (
                  <button
                    key={sub.key}
                    onClick={() => handleSubcategoryClick(sub.key)}
                    className={`min-h-[44px] px-4 py-2 rounded-full border text-sm font-medium transition-colors
                      ${selected
                        ? 'bg-sadak-green border-sadak-green text-white'
                        : 'bg-white border-sadak-card text-sadak-text active:bg-sadak-bg'}`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {/* SECTION: How serious? */}
        <section>
          <h2 className="text-base font-bold text-sadak-text mb-3">{t('howSerious')}</h2>
          <div className="flex rounded-2xl overflow-hidden border border-sadak-card">
            {SEVERITY_OPTIONS.map((opt, i) => {
              const selected = severity === opt.key
              return (
                <button
                  key={opt.key}
                  onClick={() => handleSeverityClick(opt.key)}
                  className={`flex-1 min-h-[44px] text-sm font-semibold transition-colors
                    ${i > 0 ? 'border-l border-sadak-card' : ''}
                    ${selected
                      ? 'bg-sadak-green text-white'
                      : 'bg-white text-sadak-text active:bg-sadak-bg'}`}
                >
                  {t(opt.labelKey)}
                </button>
              )
            })}
          </div>
          {severity === 'dangerous' && (
            <div className="mt-3 flex items-start gap-2 bg-red-50 border border-red-200 rounded-2xl p-3">
              <AlertTriangle size={16} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700 leading-relaxed">{t('dangerousWarning')}</p>
            </div>
          )}
        </section>

        {/* SECTION: Description (optional) */}
        <section>
          <h2 className="text-base font-bold text-sadak-text mb-3">{t('descriptionOptional')}</h2>
          <div className="relative">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 500))}
              placeholder={t('descriptionPlaceholder')}
              rows={4}
              className="w-full bg-white border border-sadak-card rounded-2xl px-4 py-3 text-sm text-sadak-text placeholder-sadak-muted resize-none focus:outline-none focus:border-sadak-green transition-colors"
            />
            <span className="absolute bottom-3 right-3 text-xs text-sadak-muted">
              {description.length}/500
            </span>
          </div>
          <button
            onClick={handleHelpMeWrite}
            disabled={describeButtonDisabled || !selectedCategory || !selectedSubcategory || !severity}
            className="mt-2 flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl border-2 border-sadak-green text-sadak-green font-semibold text-sm disabled:opacity-40 disabled:cursor-not-allowed active:bg-sadak-green/10 transition-colors"
          >
            {describeLoading ? (
              <span className="w-4 h-4 border-2 border-sadak-green border-t-transparent rounded-full animate-spin" />
            ) : (
              <Sparkles size={16} />
            )}
            {t('helpMeWrite')}
          </button>
          {describeError && (
            <p className="mt-1.5 text-xs text-red-600">{describeError}</p>
          )}
        </section>

        {/* SECTION: Who is affected? */}
        <section>
          <h2 className="text-base font-bold text-sadak-text mb-3">{t('whoAffected')}</h2>
          <div className="flex flex-wrap gap-2">
            {AFFECTED_OPTIONS.map((opt) => {
              const label = t(opt.enKey)
              const selected = affected.includes(opt.key)
              return (
                <button
                  key={opt.key}
                  onClick={() => toggleAffected(opt.key)}
                  className={`min-h-[44px] px-4 py-2 rounded-full border text-sm font-medium transition-colors
                    ${selected
                      ? 'bg-sadak-green border-sadak-green text-white'
                      : 'bg-white border-sadak-card text-sadak-text active:bg-sadak-bg'}`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </section>

      </main>

      {/* Footer */}
      <footer className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-sadak-card p-4 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-[640px] mx-auto">
          <button
            disabled={!canProceed}
            onClick={() => navigate('/report/v2/location')}
            className="w-full min-h-[48px] rounded-2xl bg-sadak-green text-white font-bold text-base disabled:opacity-40 disabled:cursor-not-allowed active:bg-sadak-dark-green transition-colors"
          >
            {t('nextLocation')}
          </button>
        </div>
      </footer>

      {showDiscard && <DiscardDialog onDiscard={discardAll} onKeep={() => setShowDiscard(false)} t={t} />}
    </div>
  )
}
