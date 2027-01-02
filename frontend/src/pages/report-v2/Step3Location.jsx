import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin, AlertTriangle, X, Loader2, ChevronDown } from 'lucide-react'
import { useReportWizard } from '../../contexts/ReportWizardContext'
import { reverseGeocode } from '../../api/geo'
import { getNearbyReports, upvoteReport } from '../../api/reports'
import WizardHeader from './WizardHeader'
import WizardLayout from './WizardLayout'
import DiscardDialog from './DiscardDialog'
import { useLang, tr } from './i18n'
import WizardPrimaryButton from '../../components/wizard/WizardPrimaryButton'
import { MUNICIPALITIES, findWard } from '../../utils/wards'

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
    municipality: savedMunicipality,
    ward: savedWard,
    setMunicipality: saveMunicipality,
    setWard: saveWard,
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

  // Ward GeoJSON and derived municipality/ward state
  const [geojsonData, setGeojsonData] = useState(null)
  const [geojsonFailed, setGeojsonFailed] = useState(false)
  const [municipality, setMunicipality] = useState(savedMunicipality || null)
  const [ward, setWard] = useState(savedWard || null)
  // 'found' | 'notfound' | null — tracks last findWard result for the current pin
  const [wardHint, setWardHint] = useState(null)
  // true while the user has manually edited the selects after the pin last moved
  const userChoseMunOrWard = useRef(false)
  // Last pin position that triggered an auto-fill, so returning from Review
  // (which fires moveend again from the same coords) doesn't re-overwrite a manual choice
  const lastAutoFillPin = useRef(null)

  const debounceRef = useRef(null)

  // Fetch ward GeoJSON on mount
  useEffect(() => {
    fetch('/valley-wards.json')
      .then(r => r.json())
      .then(data => setGeojsonData(data))
      .catch(() => setGeojsonFailed(true))
  }, [])

  // Helper: try to auto-fill municipality+ward from a [lat, lng] pin.
  // Only runs when the user has NOT manually touched the selects since the
  // pin last moved, and only when the pin differs from the last auto-fill.
  const autoFillWard = useCallback((la, ln, geojson) => {
    if (userChoseMunOrWard.current) return
    // Skip the Kathmandu default — only fill from real user-set locations
    if (la === KATHMANDU[0] && ln === KATHMANDU[1]) return
    const pinKey = `${la},${ln}`
    if (lastAutoFillPin.current === pinKey) return
    lastAutoFillPin.current = pinKey
    if (!geojson) {
      setWardHint('notfound')
      return
    }
    const result = findWard(la, ln, geojson)
    if (result) {
      setMunicipality(result.municipality)
      setWard(result.ward)
      setWardHint('found')
    } else {
      setMunicipality(null)
      setWard(null)
      setWardHint('notfound')
    }
  }, [])

  // If GeoJSON loads after the location is already set, fill then.
  useEffect(() => {
    if (geojsonData && locationSet) {
      autoFillWard(center[0], center[1], geojsonData)
    }
  }, [geojsonData]) // eslint-disable-line react-hooks/exhaustive-deps

  // On mount: request GPS
  useEffect(() => {
    if (savedLat && savedLng) {
      setCenter([savedLat, savedLng])
      setLocationSet(true)
      // Saved values already in context — mark pin so returning from Review
      // won't overwrite the saved municipality/ward via auto-fill
      lastAutoFillPin.current = `${savedLat},${savedLng}`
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
        userChoseMunOrWard.current = false
        autoFillWard(latitude, longitude, geojsonData)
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
        userChoseMunOrWard.current = false
        autoFillWard(latitude, longitude, geojsonData)
      },
      () => {
        setGpsError(true)
        setGpsErrorDismissed(false)
        setGpsRetrying(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }, [geojsonData, autoFillWard])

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
    userChoseMunOrWard.current = false
    handleMoveEnd(newCenter)
    autoFillWard(newCenter[0], newCenter[1], geojsonData)
  }, [handleMoveEnd, geojsonData, autoFillWard])

  const handleNext = () => {
    const [la, ln] = center
    setLocation({ lat: la, lng: ln, accuracy, area_name: areaName, area_name_ne: areaNameNe })
    saveLandmark(landmark)
    // Send both or neither
    const bothSet = municipality && ward !== null
    saveMunicipality(bothSet ? municipality : null)
    saveWard(bothSet ? ward : null)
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

  // Next is disabled when location not set, or when findWard found a ward but
  // the user hasn't confirmed both selects yet.
  const wardRequired = wardHint === 'found'
  const nextDisabled = !locationSet || (wardRequired && !(municipality && ward !== null))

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
          disabled={nextDisabled}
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

        {/* Municipality + Ward selects */}
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2 items-start">
            {/* Municipality — flexible width */}
            <div className="relative flex-1 min-w-0">
              <select
                value={municipality || ''}
                onChange={e => {
                  setMunicipality(e.target.value || null)
                  setWard(null)
                  userChoseMunOrWard.current = true
                }}
                className="w-full h-12 px-3 pr-8 bg-sadak-card border border-sadak-border rounded-xl text-sadak-text text-base focus:outline-none focus:ring-2 focus:ring-sadak-brand appearance-none"
              >
                <option value="">{t('municipalityPlaceholder')}</option>
                {MUNICIPALITIES.map(m => (
                  <option key={m.en} value={m.en}>
                    {lang === 'ne' ? m.ne : m.en}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sadak-muted pointer-events-none" />
            </div>
            {/* Ward — fixed ~104px */}
            <div className="relative" style={{ width: 104 }}>
              <select
                value={ward !== null ? String(ward) : ''}
                onChange={e => {
                  setWard(e.target.value ? Number(e.target.value) : null)
                  userChoseMunOrWard.current = true
                }}
                disabled={!municipality}
                className="w-full h-12 px-3 pr-8 bg-sadak-card border border-sadak-border rounded-xl text-sadak-text text-base focus:outline-none focus:ring-2 focus:ring-sadak-brand appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">{t('wardPlaceholder')}</option>
                {municipality && (() => {
                  const m = MUNICIPALITIES.find(m => m.en === municipality)
                  if (!m) return null
                  return Array.from({ length: m.wards }, (_, i) => i + 1).map(n => (
                    <option key={n} value={String(n)}>{n}</option>
                  ))
                })()}
              </select>
              <ChevronDown size={16} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sadak-muted pointer-events-none" />
            </div>
          </div>
          {/* Hint text */}
          {wardHint === 'found' && (
            <p className="text-sadak-muted text-xs">{t('wardFillHint')}</p>
          )}
          {(wardHint === 'notfound' || geojsonFailed) && (
            <p className="text-sadak-muted text-xs">{t('wardNotFoundHint')}</p>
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
