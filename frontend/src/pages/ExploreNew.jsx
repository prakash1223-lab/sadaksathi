import { useState, useRef, useCallback, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { X, MapPin, Image, AlertTriangle, Loader2, ChevronDown } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { reverseGeocode } from '../api/geo'
import { createPost } from '../api/posts'
import { compressPhoto } from '../utils/compressPhoto'
import { showGlobalToast } from '../utils/toast'
import { t as tr } from '../i18n'
import Avatar from '../components/Avatar'
import MapPanel from './report-v2/MapPanel'
import { MUNICIPALITIES, findWard } from '../utils/wards'

const TOPICS = ['water', 'garbage', 'roads', 'electricity', 'noise', 'safety', 'other']

const TOPIC_KEYS = {
  water:       'topicWater',
  garbage:     'topicGarbage',
  roads:       'topicRoads',
  electricity: 'topicElectricity',
  noise:       'topicNoise',
  safety:      'topicSafety',
  other:       'topicOther',
}

function initials(name = '') {
  const parts = name.trim().split(' ')
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase()
}

export default function ExploreNew() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { lang } = useSettings()
  const t = (key) => tr(key, lang)

  const [text,          setText]          = useState('')
  const [topic,         setTopic]         = useState('')
  const [areaName,      setAreaName]      = useState('')
  const [lat,           setLat]           = useState(null)
  const [lng,           setLng]           = useState(null)
  const [locationError, setLocationError] = useState(false)
  const [photos,        setPhotos]        = useState([])   // array of File
  const [previews,      setPreviews]      = useState([])   // array of object URL
  const [submitting,    setSubmitting]    = useState(false)
  const [gettingLoc,    setGettingLoc]    = useState(false)

  const [geojsonData,  setGeojsonData]  = useState(null)
  const [pinLat,       setPinLat]       = useState(null)
  const [pinLng,       setPinLng]       = useState(null)
  const [municipality, setMunicipality] = useState(null)
  const [ward,         setWard]         = useState(null)
  // null = no pin yet, 'found' = findWard succeeded, 'notfound' = findWard returned null
  const [mapHint,      setMapHint]      = useState(null)
  const [mapCenter,    setMapCenter]    = useState([27.7172, 85.3240])
  const userTypedArea = useRef(false)
  const geocodeGenRef = useRef(0)
  const userChoseMunicipalityOrWard = useRef(false)

  const fileInputRef = useRef(null)
  // Keep a ref in sync with previews so the unmount cleanup can revoke all URLs
  const previewsRef = useRef([])
  useEffect(() => { previewsRef.current = previews }, [previews])

  // Revoke preview object URLs on unmount to avoid memory leaks
  useEffect(() => {
    return () => { previewsRef.current.forEach(url => URL.revokeObjectURL(url)) }
  }, [])

  // ── Back / close ───────────────────────────────────────────────────────────
  const handleClose = () => {
    if (text.trim()) {
      if (!window.confirm(t('discardConfirm'))) return
    }
    navigate('/explore')
  }

  // ── Location ───────────────────────────────────────────────────────────────
  const handleMapLocate = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationError(true)
      return
    }
    setGettingLoc(true)
    setLocationError(false)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        const roundedLat = parseFloat(latitude.toFixed(5))
        const roundedLng = parseFloat(longitude.toFixed(5))
        setPinLat(roundedLat)
        setPinLng(roundedLng)
        setLat(roundedLat)
        setLng(roundedLng)
        setMapCenter([roundedLat, roundedLng])
        userChoseMunicipalityOrWard.current = false
        if (geojsonData) {
          const result = findWard(roundedLat, roundedLng, geojsonData)
          if (result) {
            setMunicipality(result.municipality)
            setWard(result.ward)
            setMapHint('found')
          } else {
            setMunicipality(null)
            setWard(null)
            setMapHint('notfound')
          }
        } else {
          setMunicipality(null)
          setWard(null)
          setMapHint('notfound')
        }
        // Clear the locating indicator immediately — do not wait for geocode
        setGettingLoc(false)
        const gen = ++geocodeGenRef.current
        reverseGeocode({ lat: roundedLat, lng: roundedLng })
          .then(res => {
            if (geocodeGenRef.current !== gen) return
            if (!userTypedArea.current) {
              const { area_name, area_name_ne } = res.data
              const display = (lang === 'ne' && area_name_ne) ? area_name_ne : area_name
              setAreaName(display || '')
            }
          })
          .catch(() => {})
      },
      () => {
        setLocationError(true)
        setGettingLoc(false)
      },
      { timeout: 10000 }
    )
  }, [geojsonData, lang])

  const handleMapDrag = useCallback((coords) => {
    const [dLat, dLng] = coords
    const roundedLat = parseFloat(dLat.toFixed(5))
    const roundedLng = parseFloat(dLng.toFixed(5))
    setPinLat(roundedLat)
    setPinLng(roundedLng)
    setLat(roundedLat)
    setLng(roundedLng)
    setMapCenter([roundedLat, roundedLng])
    userChoseMunicipalityOrWard.current = false
    if (geojsonData) {
      const result = findWard(roundedLat, roundedLng, geojsonData)
      if (result) {
        setMunicipality(result.municipality)
        setWard(result.ward)
        setMapHint('found')
      } else {
        setMunicipality(null)
        setWard(null)
        setMapHint('notfound')
      }
    } else {
      setMunicipality(null)
      setWard(null)
      setMapHint('notfound')
    }
    const gen = ++geocodeGenRef.current
    reverseGeocode({ lat: roundedLat, lng: roundedLng })
      .then(res => {
        if (geocodeGenRef.current !== gen) return
        if (!userTypedArea.current) {
          const { area_name, area_name_ne } = res.data
          const display = (lang === 'ne' && area_name_ne) ? area_name_ne : area_name
          setAreaName(display || '')
        }
      })
      .catch(() => {})
  }, [geojsonData, lang])

  // ── onMoveEnd threshold (Fix 2) ───────────────────────────────────────────
  const handleMoveEnd = useCallback((coords) => {
    // Ignore if no pin has been set yet
    if (pinLat === null || pinLng === null) return
    const [mLat, mLng] = coords
    // Only treat as a drag if centre moved more than 0.00005 from the pin
    if (Math.abs(mLat - pinLat) <= 0.00005 && Math.abs(mLng - pinLng) <= 0.00005) return
    handleMapDrag(coords)
  }, [pinLat, pinLng, handleMapDrag])

  // ── GeoJSON fetch on mount ─────────────────────────────────────────────────
  useEffect(() => {
    fetch('/valley-wards.json')
      .then(r => r.json())
      .then(data => setGeojsonData(data))
      .catch(() => {})
  }, [])

  // ── Photos ─────────────────────────────────────────────────────────────────
  const handleFileChange = useCallback(async (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return

    // Compress in parallel before mutating state to avoid a race where two
    // rapid picks both read photos.length === 0 and both add up to 6 items.
    const compressed = await Promise.all(files.map(f => compressPhoto(f)))
    const newUrls = compressed.map(f => URL.createObjectURL(f))

    // Compute the final accepted/ignored slice once, using a ref snapshot of
    // current photos so both setPhotos and setPreviews get the same slots value
    // and the arrays can never diverge.
    const currentLen = previewsRef.current.length
    const slots = Math.max(0, 3 - currentLen)
    const ignored = Math.max(0, compressed.length - slots)
    const acceptedFiles = compressed.slice(0, slots)
    const acceptedUrls  = newUrls.slice(0, slots)

    // Revoke URLs that exceed the slot limit immediately.
    newUrls.slice(slots).forEach(url => URL.revokeObjectURL(url))

    if (slots > 0) {
      setPhotos(prev => [...prev, ...acceptedFiles])
      setPreviews(prev => [...prev, ...acceptedUrls])
    }

    if (ignored > 0) {
      showGlobalToast(t('maxThreePhotos'), 'warn')
    }

    // Reset input so the same file can be re-added after removal
    e.target.value = ''
  }, [t])

  const removePhoto = (index) => {
    URL.revokeObjectURL(previews[index])
    setPhotos(prev => prev.filter((_, i) => i !== index))
    setPreviews(prev => prev.filter((_, i) => i !== index))
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  const canPost = text.trim().length > 0 && topic && areaName.trim().length > 0 && municipality !== null && ward !== null

  const handleSubmit = async () => {
    if (!canPost || submitting) return
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('text', text.trim())
      fd.append('topic', topic)
      fd.append('area_name', areaName.trim())
      if (lat !== null && lng !== null) {
        fd.append('latitude', lat)
        fd.append('longitude', lng)
      }
      if (municipality) fd.append('municipality', municipality)
      if (ward !== null) fd.append('ward', String(ward))
      photos.forEach(f => fd.append('photos', f))

      const res = await createPost(fd)
      showGlobalToast(t('postedToast'), 'success')
      navigate(`/posts/${res.data.id}`, { replace: true })
    } catch (err) {
      const status = err.response?.status
      if (status === 400) {
        showGlobalToast(err.response?.data?.detail || err.response?.data?.message || t('couldNotPost'), 'error')
      } else if (status === 429) {
        // axios client already shows a toast
      } else {
        showGlobalToast(t('couldNotPost'), 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const userInitials = user?.name ? initials(user.name) : '?'

  return (
    <div className="min-h-screen bg-sadak-bg flex flex-col" style={{ fontFamily: "'Inter',system-ui,sans-serif" }}>
      {/* ── Header ── */}
      <header className="sticky top-0 z-30 bg-sadak-card border-b border-sadak-border">
        <div className="flex items-center h-14 px-4 gap-3">
          <button
            onClick={handleClose}
            aria-label={tr('close', lang)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-sadak-muted hover:text-sadak-ink transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 rounded-lg"
          >
            <X size={20} />
          </button>
          <h1 className="flex-1 text-center text-base font-bold text-sadak-ink">
            {t('newPost')}
          </h1>
          {/* spacer to centre the title */}
          <div className="min-w-[44px]" />
        </div>
      </header>

      {/* ── Scrollable body ── */}
      <div className="flex-1 overflow-y-auto" style={{ paddingBottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' }}>
        <div className="max-w-xl mx-auto px-4 py-5 space-y-5">

          {/* Author row */}
          <div className="flex items-center gap-3">
            <Avatar url={user?.avatar_url} initials={userInitials} size={40} />
            <div>
              <p className="text-sm font-semibold text-sadak-ink leading-tight">{user?.name || ''}</p>
              <p className="text-xs text-sadak-muted mt-0.5">{t('everyoneCanSee')}</p>
            </div>
          </div>

          {/* Textarea */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-1.5">
              {t('whatIsTheProblem')}
            </label>
            <textarea
              value={text}
              onChange={e => setText(e.target.value.slice(0, 500))}
              maxLength={500}
              rows={5}
              placeholder={t('problemPlaceholder')}
              className="w-full border border-sadak-border rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand bg-sadak-bg text-sadak-ink placeholder:text-sadak-muted transition-all"
            />
            <p className="text-xs text-sadak-muted text-right mt-1">{text.length} / 500</p>
          </div>

          {/* Topic chips */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-2">
              {t('topicRequired')}
            </label>
            <div className="flex flex-wrap gap-2">
              {TOPICS.map(tp => {
                const selected = topic === tp
                return (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setTopic(tp)}
                    className={[
                      'px-3 py-1.5 rounded-full text-sm font-medium border transition-all min-h-[36px]',
                      selected
                        ? 'border-sadak-brand text-sadak-brand bg-sadak-tint'
                        : 'border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand hover:bg-sadak-tint',
                    ].join(' ')}
                  >
                    {t(TOPIC_KEYS[tp])}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Map pin */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-1.5">
              {t('mapPinLabel')}
            </label>
            <div className="relative z-0 isolate rounded-xl overflow-hidden" style={{height: '220px'}}>
              <MapPanel
                center={mapCenter}
                accuracy={null}
                onMoveEnd={handleMoveEnd}
                onUserDrag={handleMapDrag}
                onLocate={handleMapLocate}
                dragHint={t('dragMapHint')}
              />
            </div>
            {gettingLoc && (
              <p className="text-xs text-sadak-muted mt-1.5">{t('findingLocation')}</p>
            )}
            {locationError && (
              <p className="text-xs mt-1.5" style={{color: 'var(--color-status-open)'}}>
                {t('locationDeniedPost')}
              </p>
            )}
          </div>

          {/* Municipality select */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-1.5">
              {t('municipalityRequired')}
            </label>
            <div className="relative">
              <select
                value={municipality || ''}
                onChange={e => {
                  setMunicipality(e.target.value || null)
                  setWard(null)
                  userChoseMunicipalityOrWard.current = true
                }}
                className="w-full border border-sadak-border rounded-xl px-3 py-2.5 text-sm bg-sadak-bg text-sadak-ink focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand transition-all appearance-none"
              >
                <option value="">{t('municipalityPlaceholder')}</option>
                {MUNICIPALITIES.map(m => (
                  <option key={m.en} value={m.en}>
                    {lang === 'ne' ? m.ne : m.en}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-sadak-muted pointer-events-none" />
            </div>
          </div>

          {/* Ward select */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-1.5">
              {t('wardRequired')}
            </label>
            <div className="relative">
              <select
                value={ward !== null ? String(ward) : ''}
                onChange={e => {
                  setWard(e.target.value ? Number(e.target.value) : null)
                  userChoseMunicipalityOrWard.current = true
                }}
                disabled={!municipality}
                className="w-full border border-sadak-border rounded-xl px-3 py-2.5 text-sm bg-sadak-bg text-sadak-ink focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand transition-all appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">{t('wardPlaceholder')}</option>
                {municipality && MUNICIPALITIES.find(m => m.en === municipality)
                  ? Array.from({ length: MUNICIPALITIES.find(m => m.en === municipality).wards }, (_, i) => i + 1).map(n => (
                      <option key={n} value={String(n)}>{n}</option>
                    ))
                  : null
                }
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-sadak-muted pointer-events-none" />
            </div>
            {!userChoseMunicipalityOrWard.current && mapHint === 'found' && (
              <p className="text-xs text-sadak-muted mt-1.5">{t('mapFillHint')}</p>
            )}
            {!userChoseMunicipalityOrWard.current && mapHint === 'notfound' && (
              <p className="text-xs text-sadak-muted mt-1.5">{t('wardNotFound')}</p>
            )}
          </div>

          {/* Area */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-1.5">
              {t('areaRequired')}
            </label>
            <div className="flex items-center border border-sadak-border rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-sadak-brand/40 focus-within:border-sadak-brand transition-all bg-sadak-bg">
              <span className="pl-3 shrink-0 text-sadak-muted">
                <MapPin size={16} />
              </span>
              <input
                type="text"
                value={areaName}
                onChange={e => {
                  userTypedArea.current = true
                  setAreaName(e.target.value)
                }}
                maxLength={120}
                placeholder={t('areaPlaceholder')}
                className="flex-1 px-2.5 py-2.5 text-sm bg-transparent focus:outline-none text-sadak-ink placeholder:text-sadak-muted min-w-0"
              />
            </div>
          </div>

          {/* Photos */}
          <div>
            <label className="block text-sm font-semibold text-sadak-ink mb-2">
              {t('photosOptional')}
            </label>
            <div className="flex flex-wrap gap-2">
              {/* Preview tiles */}
              {previews.map((src, i) => (
                <div key={i} className="relative w-24 h-24 rounded-xl overflow-hidden border border-sadak-border">
                  <img src={src} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label="Remove photo"
                    className="absolute top-1 right-1 w-6 h-6 bg-black/60 text-white rounded-full flex items-center justify-center hover:bg-black/80 transition-colors"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}

              {/* Add tile — hidden once 3 photos */}
              {photos.length < 3 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-24 h-24 rounded-xl border-2 border-dashed border-sadak-border flex flex-col items-center justify-center gap-1 text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand transition-colors"
                >
                  <Image size={20} />
                  <span className="text-xs font-medium">{t('addPhoto')}</span>
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Kindness note */}
          <div className="bg-sadak-tint border border-sadak-border rounded-xl px-4 py-3 text-xs text-sadak-muted">
            {t('kindnessNote')}
          </div>

          {/* Make a report note */}
          <div className="flex items-start gap-2 bg-sadak-tint border border-sadak-border rounded-xl px-4 py-3 text-xs text-sadak-muted">
            <AlertTriangle size={14} className="shrink-0 mt-0.5 text-sadak-brand" />
            <span>
              {t('makeReportInstead')}{' '}
              <Link to="/report/new" className="text-sadak-brand font-semibold hover:underline">
                {t('makeReportLink')}
              </Link>{' '}
              {t('makeReportSuffix')}
            </span>
          </div>

        </div>
      </div>

      {/* ── Sticky Post button ── */}
      <div
        className="fixed bottom-0 left-0 right-0 z-30 bg-sadak-card border-t border-sadak-border"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="max-w-xl mx-auto px-4 pt-3">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canPost || submitting}
          className="w-full min-h-[48px] bg-sadak-brand text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
        >
          {submitting && <Loader2 size={18} className="animate-spin" />}
          {t('postButton')}
        </button>
        </div>
      </div>
    </div>
  )
}
