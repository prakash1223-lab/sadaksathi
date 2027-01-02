import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send, AlertTriangle, CheckCircle } from 'lucide-react'
import { useReportWizard } from '../../contexts/ReportWizardContext'
import { submitReportV2 } from '../../api/reports'
import WizardHeader from './WizardHeader'
import WizardLayout from './WizardLayout'
import DiscardDialog from './DiscardDialog'
import { useLang, tr } from './i18n'
import { CATEGORIES, getSubtype } from '../../constants/categories'
import WizardTile from '../../components/wizard/WizardTile'
import WizardPrimaryButton from '../../components/wizard/WizardPrimaryButton'
import { wardLabel } from '../../utils/wards'

const SEVERITY_PILL = {
  minor:     { backgroundColor: '#F4ECE6', color: '#C2410C' },
  serious:   { backgroundColor: '#F4ECE6', color: '#C2410C' },
  dangerous: { backgroundColor: '#F4ECE6', color: '#C2410C' },
}

export default function Step4Review() {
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
    lat,
    lng,
    accuracy,
    area_name,
    area_name_ne,
    landmark,
    municipality,
    ward,
    resetWizard,
  } = useReportWizard()

  const [isAnonymous, setIsAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [successData, setSuccessData] = useState(null)
  const [showDiscard, setShowDiscard] = useState(false)

  // Guard: if wizard context was lost (page refresh wipes in-memory state),
  // send the user back to the beginning rather than showing a broken review.
  useEffect(() => {
    if (!photos.length || !selectedCategory || !lat || !lng) {
      navigate('/report/new', { replace: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Depend on name+size (not the File reference) so StrictMode double-invoke
  // and array re-creations don't revoke the URL before the img loads.
  const photoKey = photos[0] ? `${photos[0].name}-${photos[0].size}` : null
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null)
  useEffect(() => {
    if (!photos[0]) { setPhotoPreviewUrl(null); return }
    const url = URL.createObjectURL(photos[0])
    setPhotoPreviewUrl(url)
    return () => { URL.revokeObjectURL(url); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoKey])

  // Derive labels
  const catObj = CATEGORIES[selectedCategory]
  const catLabel = catObj?.labelEn || selectedCategory || '—'
  const subObj = getSubtype(selectedCategory, selectedSubcategory)
  const subLabel = subObj?.labelEn || (selectedSubcategory ? selectedSubcategory.replace(/_/g, ' ') : '—')

  const handleSubmit = async () => {
    if (submitting) return

    // If context was lost (page refresh) or location step was skipped,
    // lat/lng will be null — sending "null" to the server causes a 422.
    // Redirect back to the location step so the user can set coordinates.
    if (lat == null || lng == null) {
      navigate('/report/new/location')
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      const fd = new FormData()
      if (photos[0]) fd.append('photo', photos[0])
      if (photos[1]) fd.append('photo_2', photos[1])
      if (photos[2]) fd.append('photo_3', photos[2])
      fd.append('category', selectedCategory || '')
      fd.append('subcategory', selectedSubcategory || '')
      fd.append('severity', severity || '')
      if (description) fd.append('description', description)
      if (affected?.length) fd.append('affected', JSON.stringify(affected))
      fd.append('lat', String(lat))
      fd.append('lng', String(lng))
      if (accuracy != null) fd.append('accuracy', String(accuracy))
      if (area_name) fd.append('area_name', area_name)
      if (area_name_ne) fd.append('area_name_ne', area_name_ne)
      if (landmark) fd.append('landmark', landmark)
      // Send both or neither
      if (municipality && ward !== null && ward !== undefined) {
        fd.append('municipality', municipality)
        fd.append('ward', String(ward))
      }
      fd.append('is_anonymous', isAnonymous ? 'true' : 'false')
      if (aiResult?.category) fd.append('ai_category', aiResult.category)
      if (aiResult?.subcategory) fd.append('ai_subcategory', aiResult.subcategory)

      const res = await submitReportV2(fd)
      resetWizard()
      setSuccessData({ id: res.data?.id })
    } catch (err) {
      if (err?.response?.status === 429) {
        setSubmitError(t('rateLimitMsg'))
      } else {
        const detail = err?.response?.data?.detail
        setSubmitError(
          typeof detail === 'string' ? detail : t('submitError')
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ── Success screen ────────────────────────────────────────────────────────
  if (successData) {
    return (
      <div className="min-h-screen bg-sadak-bg flex flex-col items-center justify-center px-6 text-center gap-6">
        <CheckCircle size={72} style={{ color: '#C2410C' }} />
        <div>
          <h1 className="text-2xl font-bold text-sadak-text">{t('reportSent')}</h1>
          <p className="text-sadak-muted mt-2 text-sm">{t('notifyWhenChanged')}</p>
        </div>
        <div className="flex flex-col gap-3 w-full max-w-xs">
          {successData.id && (
            <button
              onClick={() => navigate(`/reports/${successData.id}`)}
              className="w-full h-12 rounded-2xl text-white font-bold"
              style={{ background: '#C2410C' }}
            >
              {t('viewMyReport')}
            </button>
          )}
          <button
            onClick={() => navigate('/')}
            className="w-full h-12 rounded-2xl border border-sadak-border bg-sadak-card text-sadak-text font-semibold"
          >
            {t('backToHome')}
          </button>
        </div>
      </div>
    )
  }

  // ── Main review screen ────────────────────────────────────────────────────
  return (
    <WizardLayout
      header={
        <WizardHeader
          step={4}
          title={t('reportAnIssue')}
          onBack={() => navigate('/report/new/location')}
          onClose={() => setShowDiscard(true)}
          ariaLabel="Step 4 of 4"
        />
      }
      footer={
        <div className="flex flex-col gap-2">
          {submitError && (
            <p className="text-red-600 text-sm text-center">{submitError}</p>
          )}
          <WizardPrimaryButton
            onClick={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                {t('uploadingPhotos')}
              </span>
            ) : submitError ? (
              t('tryAgain')
            ) : (
              <span className="flex items-center justify-center gap-2">
                <Send size={18} />
                {t('sendReport')}
              </span>
            )}
          </WizardPrimaryButton>
        </div>
      }
    >
      {/* Heading */}
      <h1 className="text-xl font-bold mb-4" style={{ color: '#C2410C' }}>{t('checkAndSend')}</h1>

      {/* Summary card */}
      <div className="bg-sadak-card border border-sadak-border rounded-2xl p-4">
        <div className="flex gap-3 items-start">
          {/* Photo thumbnail with +N badge */}
          <div className="relative shrink-0" style={{ width: 60, height: 60 }}>
            {photoPreviewUrl ? (
              <img
                src={photoPreviewUrl}
                alt="Report photo"
                className="w-full h-full object-cover rounded-lg"
              />
            ) : (
              <div className="w-full h-full rounded-lg bg-sadak-card" />
            )}
            {photos.length > 1 && (
              <span className="absolute bottom-0.5 right-0.5 bg-black/70 text-white text-xs rounded-full px-1 leading-5">
                +{photos.length - 1}
              </span>
            )}
          </div>

          {/* Details */}
          <div className="flex-1 min-w-0">
            <p className="text-sadak-text text-sm font-bold leading-snug">
              {catLabel} · {subLabel}
            </p>
            {severity && SEVERITY_PILL[severity] && (
              <span
                style={SEVERITY_PILL[severity]}
                className="inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full mt-1"
              >
                {t('severity' + severity.charAt(0).toUpperCase() + severity.slice(1))}
              </span>
            )}
            <p className="text-sadak-muted text-xs mt-1">{area_name || '—'}</p>
            {municipality && ward && (
              <p className="text-sadak-muted text-xs mt-0.5">
                {wardLabel(municipality, ward, lang)}
              </p>
            )}
            {description && (
              <p className="text-sadak-muted text-xs mt-1 italic">
                "{description.length > 100 ? description.slice(0, 100) + '…' : description}"
              </p>
            )}
          </div>
        </div>

        {/* Edit links */}
        <div className="flex gap-3 mt-3 pt-3 border-t border-sadak-border">
          <button
            onClick={() => navigate('/report/new')}
            className="text-xs underline"
            style={{ color: '#C2410C' }}
          >
            {t('edit')} photo
          </button>
          <button
            onClick={() => navigate('/report/new/details')}
            className="text-xs underline"
            style={{ color: '#C2410C' }}
          >
            {t('edit')} details
          </button>
          <button
            onClick={() => navigate('/report/new/location')}
            className="text-xs underline"
            style={{ color: '#C2410C' }}
          >
            {t('edit')} location
          </button>
        </div>
      </div>

      {/* Anonymity section */}
      <h2 className="text-base font-bold text-sadak-text mt-6 mb-3">{t('howNameAppear')}</h2>
      <div className="flex flex-col gap-2">
        {[
          { value: false, title: t('showMyName'),     sub: t('showMyNameSub') },
          { value: true,  title: t('anonymousCitizen'), sub: t('anonymousCitizenSub') },
        ].map((opt) => (
          <WizardTile
            key={String(opt.value)}
            selected={isAnonymous === opt.value}
            onClick={() => setIsAnonymous(opt.value)}
            className="flex-1 text-left p-4 rounded-2xl min-h-0 items-start gap-0"
          >
            <div className="flex items-center gap-2 mb-0.5">
              <span
                className="w-4 h-4 rounded-full border-2 flex-shrink-0"
                style={
                  isAnonymous === opt.value
                    ? { borderColor: '#C2410C', background: '#C2410C' }
                    : { borderColor: 'var(--color-border)' }
                }
              />
              <span className="text-sm font-semibold text-sadak-text">{opt.title}</span>
            </div>
            <p className="text-xs text-sadak-muted pl-6">{opt.sub}</p>
          </WizardTile>
        ))}
      </div>

      {/* Emergency banner */}
      <div className="mt-4 flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl p-4">
        <AlertTriangle size={16} className="text-red-500 mt-0.5 shrink-0" />
        <p className="text-xs text-red-700 leading-relaxed">
          {lang === 'ne' ? (
            <>कोही अहिले खतरामा छ? पहिले प्रहरी <strong>१००</strong>, दमकल <strong>१०१</strong> वा एम्बुलेन्स <strong>१०२</strong> लाई फोन गर्नुहोस्। Tole Sathi आपतकालीन सेवा होइन।</>
          ) : (
            <>Someone in danger right now? Call Police <strong>100</strong>, Fire <strong>101</strong> or Ambulance <strong>102</strong> first. Tole Sathi isn&apos;t an emergency service.</>
          )}
        </p>
      </div>

      {/* Disclaimer */}
      <p className="mt-3 text-xs text-sadak-muted text-center px-2">{t('submitDisclaimer')}</p>

      {showDiscard && (
        <DiscardDialog
          onDiscard={() => { resetWizard(); navigate('/report/new') }}
          onKeep={() => setShowDiscard(false)}
          t={t}
        />
      )}
    </WizardLayout>
  )
}
