import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin, AlertTriangle, X, Loader2 } from 'lucide-react'
import { useReportWizard } from '../../contexts/ReportWizardContext'
import { reverseGeocode } from '../../api/geo'
import { getNearbyReports, upvoteReport } from '../../api/reports'
import WizardHeader from './WizardHeader'
import WizardLayout from './WizardLayout'
import DiscardDialog from './DiscardDialog'
import { useLang, tr } from './i18n'
import WizardPrimaryButton from '../../components/wizard/WizardPrimaryButton'

const LazyMap = lazy(() => import('./MapPanel'))

const KATHMANDU = [27.7172, 85.3240]
const VALLEY_BOUNDS = { latMin: 27.55, latMax: 27.85, lngMin: 85.15, lngMax: 85.55 }

function isInValley(lat, lng) {
  return lat >= VALLEY_BOUNDS.latMin && lat <= VALLEY_BOUNDS.latMax &&
    lng >= VALLEY_BOUNDS.lngMin && lng <= VALLEY_BOUNDS.lngMax
}

function timeAgo(isoString) {
  if (!isoString) return ''
  const diff = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export default function Step3Location() {
  const navigate = useNavigate()
  const lang = useLang()
  const t = (key) => tr(key, lang)
  const {
    selectedCategory,
    setLocation,
    setLandmark: saveLandmark,
    lat: savedLat,
    lng: savedLng,
    area_name: savedAreaName,
    landmark: savedLandmark,
    resetWizard,
  } = useReportWizard()

  const [center, setCenter] = useState(KATHMANDU)
  const [accuracy, setAccuracyState] = useState(null)
  const [gpsError, setGpsError] = useState(false)
  const [gpsErrorDismissed, setGpsErrorDismissed] = useState(false)
  const [gpsRetrying, setGpsRetrying] = useState(false)
  const [valleyWarning, setValleyWarning] = useState(false)
  const [valleyDismissed, setValleyDismissed] = useState(false)
  const [areaName, setAreaName] = useState(savedAreaName || null)
  const [areaNameNe, setAreaNameNe] = useState(null)
  const [findingPlace, setFindingPlace] = useState(false)
  const [landmark, setLandmark] = useState(savedLandmark || '')
  const [locationSet, setLocationSet] = useState(!!(savedLat && savedLng))
  const [nearbyReports, setNearbyReports] = useState([])
  const [dismissedDuplicate, setDismissedDuplicate] = useState(false)
  const [showMoreNearby, setShowMoreNearby] = useState(false)
  const [showDiscard, setShowDiscard] = useState(false)

  const debounceRef = useRef(null)

  // On mount: request GPS
  useEffect(() => {
    if (savedLat && savedLng) {
      setCenter([savedLat, savedLng])
      setLocationSet(true)
      return
    }
    if (!navigator.geolocation) {
      setGpsError(true)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy: acc } = pos.coords
        setCenter([latitude, longitude])
        setAccuracyState(acc)
        setLocationSet(true)
      },
      () => {
        setGpsError(true)
        setCenter(KATHMANDU)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleRetryGPS = useCallback(() => {
    if (!navigator.geolocation) return
    setGpsRetrying(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy: acc } = pos.coords
        setCenter([latitude, longitude])
        setAccuracyState(acc)
        setLocationSet(true)
        setGpsError(false)
        setGpsErrorDismissed(false)
        setGpsRetrying(false)
      },
      () => {
        setGpsError(true)
        setGpsErrorDismissed(false)
        setGpsRetrying(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }, [])

  // Called by MapPanel's moveend (programmatic + drag) — only updates center & reverse-geocodes.
  // Does NOT set locationSet so an automatic pan (e.g. after GPS fly-in) doesn't unlock Next.
  const handleMoveEnd = useCallback((newCenter) => {
    setCenter(newCenter)
    const [la, ln] = newCenter
    setValleyWarning(!isInValley(la, ln))

    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      setFindingPlace(true)
      try {
        const res = await reverseGeocode({ lat: la, lng: ln })
        setAreaName(res.data.area_name)
        setAreaNameNe(res.data.area_name_ne)
      } catch (_) {
        setAreaName(null)
      } finally {
        setFindingPlace(false)
      }
      if (selectedCategory) {
        try {
          const res = await getNearbyReports({ lat: la, lng: ln, category: selectedCategory, radius: 50 })
          setNearbyReports(res.data || [])
          setDismissedDuplicate(false)
        } catch (_) {
          setNearbyReports([])
        }
      }
    }, 800)
  }, [selectedCategory])

  // Called by MapPanel's dragend (user-initiated drag only) — sets locationSet=true.
  const handleUserDrag = useCallback((newCenter) => {
    setLocationSet(true)
    handleMoveEnd(newCenter)
  }, [handleMoveEnd])

  const handleNext = () => {
    const [la, ln] = center
    setLocation({ lat: la, lng: ln, accuracy, area_name: areaName, area_name_ne: areaNameNe })
    saveLandmark(landmark)
    navigate('/report/new/review')
  }

  const handleBack = () => navigate('/report/new/details')
  const handleClose = () => setShowDiscard(true)

  const handleUpvote = async (report) => {
    try {
      await upvoteReport(report.id)
      resetWizard()
      window.dispatchEvent(new CustomEvent('global-toast', {
        detail: { message: tr('upvoteAdded', lang), type: 'success' }
      }))
      navigate(`/reports/${report.id}`)
    } catch (_) {}
  }

  const nearest = nearbyReports[0]
  const extraReports = nearbyReports.slice(1)

  return (
    <WizardLayout
      header={
        <WizardHeader
          step={3}
          title={t('reportAnIssue')}
          onBack={handleBack}
          onClose={handleClose}
          ariaLabel="Step 3 of 4"
        />
      }
      mapSlot={
        <Suspense fallback={
          <div className="w-full h-full bg-sadak-card flex items-center justify-center">
            <span className="text-sadak-muted text-sm">Loading map…</span>
          </div>
        }>
          <LazyMap
            center={center}
            accuracy={accuracy}
            onMoveEnd={handleMoveEnd}
            onUserDrag={handleUserDrag}
            onLocate={handleRetryGPS}
            dragHint={t('dragMapHint')}
          />
        </Suspense>
      }
      gpsWarning={
        <>
          {/* GPS error banner */}
          {gpsError && !gpsErrorDismissed && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 text-amber-800 text-sm px-4 py-3">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">{t('couldNotGetLocation')}</span>
              <button
                onClick={handleRetryGPS}
                disabled={gpsRetrying}
                className="shrink-0 flex items-center gap-1 text-xs font-semibold underline disabled:opacity-60"
                aria-label={t('tryAgain')}
              >
                {gpsRetrying
                  ? <Loader2 size={13} className="animate-spin" />
                  : t('tryAgain')}
              </button>
              <button
                onClick={() => setGpsErrorDismissed(true)}
                disabled={gpsRetrying}
                className="shrink-0 p-1 disabled:opacity-40"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Valley warning */}
          {valleyWarning && !valleyDismissed && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 text-amber-800 text-sm px-4 py-3">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">{t('valleyWarning')}</span>
              <button onClick={() => setValleyDismissed(true)} className="shrink-0 p-1">
                <X size={14} />
              </button>
            </div>
          )}
        </>
      }
      footer={
        <WizardPrimaryButton
          onClick={handleNext}
          disabled={!locationSet}
        >
          {t('nextReview')}
        </WizardPrimaryButton>
      }
    >
      {/* Below-map content */}
      <div className="flex flex-col gap-4">
        {/* Area name */}
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <MapPin size={16} style={{ color: '#C2410C' }} className="shrink-0" />
            <span className="text-sadak-text text-sm font-medium">
              {!locationSet
                ? t('moveMapToChoose')
                : findingPlace
                  ? t('findingPlace')
                  : (areaName || t('findingPlace'))}
            </span>
          </div>
          {accuracy != null && (
            <span className="text-sadak-muted text-xs pl-6">
              {t('gpsAccuracy').replace('{n}', Math.round(accuracy))}
            </span>
          )}
          {accuracy != null && accuracy > 100 && (
            <p className="text-xs text-amber-700 pl-6 mt-0.5">
              {t('accuracyWarning')}
            </p>
          )}
        </div>

        {/* Landmark input */}
        <div className="flex flex-col gap-1.5">
          <label className="text-sadak-text text-sm font-medium">
            {t('landmark')}
          </label>
          <span className="text-sadak-muted text-xs">{t('landmarkOptional')}</span>
          <input
            type="text"
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            maxLength={120}
            placeholder={t('landmarkPlaceholder')}
            className="w-full min-h-[44px] px-3 py-2.5 bg-sadak-card border border-sadak-border rounded-xl text-sadak-text text-sm placeholder:text-sadak-muted focus:outline-none focus:ring-2 focus:ring-sadak-brand"
          />
        </div>

        {/* Duplicate check card */}
        {nearest && !dismissedDuplicate && (
          <DuplicateCard
            report={nearest}
            lang={lang}
            onUpvote={() => handleUpvote(nearest)}
            onDismiss={() => setDismissedDuplicate(true)}
            onNavigate={() => navigate(`/reports/${nearest.id}`)}
          />
        )}
        {nearest && !dismissedDuplicate && extraReports.length > 0 && (
          <div>
            {!showMoreNearby ? (
              <button
                onClick={() => setShowMoreNearby(true)}
                className="text-xs underline font-medium"
              style={{ color: '#C2410C' }}
              >
                {t('seeMoreNearby').replace('{n}', extraReports.length)}
              </button>
            ) : (
              extraReports.map((r) => (
                <DuplicateCard
                  key={r.id}
                  report={r}
                  lang={lang}
                  onUpvote={() => handleUpvote(r)}
                  onDismiss={() => {}}
                  onNavigate={() => navigate(`/reports/${r.id}`)}
                />
              ))
            )}
          </div>
        )}
      </div>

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

function DuplicateCard({ report, lang, onUpvote, onDismiss, onNavigate }) {
  const t = (key) => tr(key, lang)
  const canOnlyView = report.already_upvoted || report.is_own
  return (
    <div className="border-2 rounded-xl p-3 flex flex-col gap-3 bg-sadak-card" style={{ borderColor: '#E0A100' }}>
      <div className="flex gap-3 items-start">
        {/* Thumbnail */}
        <div
          className="rounded-lg overflow-hidden shrink-0 bg-sadak-card flex items-center justify-center"
          style={{width: 60, height: 60}}
        >
          {report.photo_url
            ? <img src={report.photo_url} alt="" className="w-full h-full object-cover" />
            : <MapPin size={20} className="text-sadak-muted" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold leading-snug" style={{ color: '#E0A100' }}>
            {t('alreadyReported').replace('{n}', report.distance_m)}
          </p>
          <p className="text-sadak-muted text-xs mt-0.5">
            {[report.subcategory, `${report.upvote_count} upvotes`, timeAgo(report.created_at)].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        {canOnlyView ? (
          <button
            onClick={onNavigate}
            className="flex-1 h-11 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm font-medium"
          >
            {t('viewReport')}
          </button>
        ) : (
          <>
            <button
              onClick={onUpvote}
              className="flex-1 h-11 rounded-xl text-white text-sm font-semibold"
              style={{ background: '#C2410C' }}
            >
              {t('sameIssueUpvote')}
            </button>
            <button
              onClick={onDismiss}
              className="flex-1 h-11 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm font-medium"
            >
              {t('itsDifferent')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
