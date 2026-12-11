import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X, Camera, Image as ImageIcon, Sparkles, Plus, ShieldCheck, AlertTriangle } from 'lucide-react'
import { useReportWizard } from '../../contexts/ReportWizardContext'
import { analyzeReportPhoto } from '../../api/reports'
import { compressPhoto } from '../../utils/compressPhoto'
import { CATEGORIES } from '../../constants/categories'
import { useLang, tr } from './i18n'
import WizardHeader from './WizardHeader'
import WizardLayout from './WizardLayout'
import DiscardDialog from './DiscardDialog'
import WizardPrimaryButton from '../../components/wizard/WizardPrimaryButton'

/**
 * Report wizard (v2) — Step 1: Photo + AI suggestion.
 *
 * The old /report/new form is untouched; this is a new flow at
 * /report/new. Photos (max 3, compressed) and the AI result live in
 * ReportWizardContext so later steps can use them.
 */

const MAX_PHOTOS = 3

/* ── Empty upload area (before any photo) ─────────────────────────────────── */
function UploadArea({ onFiles, t }) {
  return (
    <div className="space-y-3">
      <button
        onClick={onFiles.camera}
        className="w-full min-h-[44px] flex items-center justify-center gap-2.5 font-semibold text-sm py-3.5 rounded-2xl active:opacity-80 transition-colors text-white"
        style={{ background: '#C2410C' }}
      >
        <Camera size={20} />
        {t('takePhoto')}
      </button>
      <button
        onClick={onFiles.gallery}
        className="w-full min-h-[44px] flex items-center justify-center gap-2.5 bg-sadak-card border border-sadak-border text-sadak-text font-semibold text-sm py-3.5 rounded-2xl active:bg-sadak-bg transition-colors"
      >
        <ImageIcon size={20} />
        {t('chooseFromGallery')}
      </button>
    </div>
  )
}

/* ── AI suggestion card ──────────────────────────────────────────────────── */
function AiCard({ onRetry, retryAfter, retryNow }) {
  const { aiLoading, aiResult, aiError } = useReportWizard()
  const lang = useLang()
  const t = (key) => tr(key, lang)

  const is429Cooldown = retryAfter && retryNow < retryAfter

  if (aiLoading) {
    // Skeleton
    return (
      <div className="bg-sadak-card rounded-3xl border border-sadak-border p-4 animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sadak-chip" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-40 bg-sadak-chip rounded-full" />
            <div className="h-3 w-56 bg-sadak-chip rounded-full" />
          </div>
        </div>
        <p className="text-xs text-sadak-muted mt-3 text-center">{t('checkingYourPhoto')}</p>
      </div>
    )
  }

  // Request failed (network error / rate limit) — distinct from a genuine
  // "not a civic issue" null result below.
  if (aiError) {
    return (
      <div className="bg-sadak-card rounded-3xl border border-sadak-border p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0">
            <AlertTriangle size={20} className="text-amber-600" />
          </div>
          <p className="text-sm text-sadak-muted leading-snug min-w-0">
            {is429Cooldown ? t('tooManyTries') : t('analysisFailed')}
          </p>
        </div>
        <button
          onClick={onRetry}
          disabled={is429Cooldown}
          className="mt-3 w-full min-h-[44px] rounded-2xl border-2 border-sadak-border font-semibold text-sm text-sadak-text active:bg-sadak-bg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {t('tryAgain')}
        </button>
      </div>
    )
  }

  if (aiResult && aiResult.category !== null && aiResult.category !== undefined) {
    const cat = CATEGORIES[aiResult.category]
    const sub = cat
      ? cat.subtypes.find((s) => s.key === aiResult.subcategory)
      : null
    const catLabel = lang === 'ne' ? cat?.labelNp : cat?.labelEn
    const subLabel = lang === 'ne' ? sub?.labelNp : sub?.labelEn

    return (
      <div className="bg-sadak-card rounded-3xl border border-sadak-border p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style={{ background: '#F4ECE6' }}>
            <Sparkles size={20} style={{ color: '#C2410C' }} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-sadak-muted leading-tight">
              {t('aiSuggests')}
            </p>
            <p className="font-bold text-sm text-sadak-text truncate">
              {subLabel ? `${catLabel} · ${subLabel}` : catLabel}
            </p>
          </div>
        </div>
        {aiResult.description && (
          <p className="text-sm text-sadak-muted mt-3 leading-relaxed">"{aiResult.description}"</p>
        )}
      </div>
    )
  }

  // ai_status="unavailable": Gemini was down/quota/timeout — user must pick manually
  if (aiResult && aiResult.ai_status === 'unavailable') {
    return (
      <div className="bg-sadak-card rounded-3xl border border-sadak-border p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-50 flex items-center justify-center shrink-0">
            <AlertTriangle size={20} className="text-amber-500" />
          </div>
          <p className="text-sm text-sadak-muted leading-snug">{t('aiUnavailable')}</p>
        </div>
      </div>
    )
  }

  // ai_status="ok" with category=null — Gemini ran but found no civic issue in the photo
  return (
    <div className="bg-sadak-card rounded-3xl border border-sadak-border p-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-sadak-bg flex items-center justify-center shrink-0">
          <ShieldCheck size={20} className="text-sadak-muted" />
        </div>
        <p className="text-sm text-sadak-muted leading-snug">{t('couldNotRecognise')}</p>
      </div>
    </div>
  )
}

/* ── Step 1 page ──────────────────────────────────────────────────────────── */
export default function Step1Photo() {
  const navigate = useNavigate()
  const lang = useLang()
  const t = (key) => tr(key, lang)

  const { photos, aiResult, aiLoading, addPhotos, removePhoto, setAiResult, setAiLoading, setAiError, resetWizard } =
    useReportWizard()

  const [showDiscard, setShowDiscard] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [previewUrls, setPreviewUrls] = useState([])
  // Bumped by the AI card's "Try again" button to re-run analysis on the
  // same first photo after a failed request.
  const [retryNonce, setRetryNonce] = useState(0)
  // 429 cooldown: timestamp until which "Try again" is disabled.
  const [retryAfter, setRetryAfter] = useState(null)
  const [retryNow, setRetryNow] = useState(Date.now())
  const cameraRef = useRef(null)
  const galleryRef = useRef(null)
  const addMoreRef = useRef(null)

  // Tick every second while in 429 cooldown so the button re-enables automatically.
  useEffect(() => {
    if (!retryAfter) return
    const id = setInterval(() => setRetryNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [retryAfter])

  // Object URLs for previews — recreate when the photos change, revoke the old ones.
  useEffect(() => {
    const urls = photos.map((p) => URL.createObjectURL(p))
    setPreviewUrls((prev) => {
      prev.forEach((u) => URL.revokeObjectURL(u))
      return urls
    })
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [photos])

  // Analyze ONLY the first photo, whenever it changes.
  useEffect(() => {
    if (!photos.length) {
      setAiResult(null)
      setAiError(null)
      return
    }
    let cancelled = false
    // Clear the previous result immediately so the skeleton shows right away
    // when the lead photo changes (avoids a one-frame stale card flash).
    setAiResult(null)
    const run = async () => {
      setAiLoading(true)
      setAiError(null)
      try {
        const res = await analyzeReportPhoto(photos[0])
        if (!cancelled) setAiResult(res.data)
      } catch (err) {
        if (!cancelled) {
          if (err?.response?.status === 429) {
            setRetryAfter(Date.now() + 120000)
          }
          setAiError(err?.response?.data?.detail || 'AI analysis failed')
          setAiResult(null)
        }
      } finally {
        if (!cancelled) setAiLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [photos.length ? photos[0] : null, retryNonce]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleFiles = async (fileList, replaceAll) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    setCompressing(true)
    try {
      const compressed = await Promise.all(files.slice(0, MAX_PHOTOS).map(compressPhoto))
      if (replaceAll) resetWizard()
      addPhotos(compressed)
    } finally {
      setCompressing(false)
      if (cameraRef.current) cameraRef.current.value = ''
      if (galleryRef.current) galleryRef.current.value = ''
      if (addMoreRef.current) addMoreRef.current.value = ''
    }
  }

  const onClose = () => {
    if (photos.length > 0) setShowDiscard(true)
    else navigate('/')
  }

  const discardAll = () => {
    setShowDiscard(false)
    resetWizard()
    navigate('/')
  }

  const canProceed = photos.length >= 1 && !aiLoading && !compressing

  return (
    <>
      {/* Hidden inputs */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files, true)}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files, true)}
      />
      <input
        ref={addMoreRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files, false)}
      />

      <WizardLayout
        header={<WizardHeader step={1} title={t('reportAnIssue')} onClose={onClose} ariaLabel={t('discardReport')} />}
        footer={
          <WizardPrimaryButton
            disabled={!canProceed}
            onClick={() => navigate('/report/new/details')}
          >
            {aiResult?.category != null ? t('useSuggestion') : t('next')}
          </WizardPrimaryButton>
        }
      >
        <h1 className="text-[26px] leading-tight font-bold mb-1.5" style={{ color: '#C2410C' }}>
          {t('whatDidYouSee')}
        </h1>
        <p className="text-sm text-sadak-muted mb-6 leading-relaxed">{t('startWithPhoto')}</p>

        {photos.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-sadak-border bg-sadak-card/60 px-6 py-12 flex flex-col items-center gap-6 mb-6"
          >
            <div className="w-16 h-16 rounded-3xl flex items-center justify-center" style={{ background: '#F4ECE6' }}>
              <Camera size={28} style={{ color: '#C2410C' }} />
            </div>
            <UploadArea
              onFiles={{ camera: () => cameraRef.current?.click(), gallery: () => galleryRef.current?.click() }}
              t={t}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Large preview = first photo */}
            <div className="relative rounded-3xl overflow-hidden bg-sadak-card">
              <img
                src={previewUrls[0]}
                alt="Selected"
                className="w-full aspect-[4/3] object-cover"
              />
              <button
                onClick={() => removePhoto(0)}
                aria-label="Remove photo"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center active:bg-black/80 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* EXIF-stripped chip */}
            <div className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full" style={{ background: '#F4ECE6', color: '#C2410C' }}>
              <ShieldCheck size={13} />
              {t('hiddenLocationRemoved')}
            </div>

            {/* Thumbnail row + add tile */}
            <div className="flex items-center gap-2 flex-wrap">
              {photos.slice(1).map((p, i) => (
                <div key={i} className="relative w-14 h-14 rounded-xl overflow-hidden">
                  <img src={previewUrls[i + 1]} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => removePhoto(i + 1)}
                    aria-label="Remove photo"
                    className="absolute top-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-black/60 text-white flex items-center justify-center"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button
                  onClick={() => addMoreRef.current?.click()}
                  className="flex items-center gap-1.5 h-14 px-4 rounded-xl border-2 border-dashed border-sadak-border bg-sadak-card/60 text-sadak-muted text-xs font-medium active:bg-sadak-card transition-colors"
                >
                  <Plus size={18} />
                  {t('addPhoto')}
                </button>
              )}
              <span className="text-xs text-sadak-muted">+ {t('upTo3Photos')}</span>
            </div>

            {/* AI analysis card */}
            <AiCard onRetry={() => setRetryNonce((n) => n + 1)} retryAfter={retryAfter} retryNow={retryNow} />
          </div>
        )}
      </WizardLayout>

      {showDiscard && <DiscardDialog onDiscard={discardAll} onKeep={() => setShowDiscard(false)} t={t} />}
    </>
  )
}
