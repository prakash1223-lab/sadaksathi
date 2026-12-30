import { useState, useEffect, useCallback, useRef } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Search, ChevronDown, X, MapPin, Loader2, ArrowUpDown } from 'lucide-react'
import { getExploreReports } from '../api/explore'
import { getPosts } from '../api/posts'
import { upvoteReport } from '../api/reports'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { t } from '../i18n'
import { MUNICIPALITIES, findWard, wardLabel } from '../utils/wards'
import ExploreCard from '../components/explore/ExploreCard'
import ExploreComposer from '../components/explore/ExploreComposer'
import PostCard from '../components/explore/PostCard'
import WeeklyStats from '../components/explore/WeeklyStats'
import TopBar from '../components/TopBar'

const TABS = ['latest', 'nearby', 'popular']

const TYPE_FILTERS = [
  { key: 'all',      label: 'filterAll' },
  { key: 'posts',    label: 'filterPosts' },
  { key: 'reports',  label: 'filterReports' },
  { key: 'unsolved', label: 'filterUnsolved' },
  { key: 'solved',   label: 'filterSolved' },
]

const CATEGORIES = [
  { key: '', label: 'catAll' },
  { key: 'roads', label: 'catRoads' },
  { key: 'streetlights_property', label: 'catStreetlights' },
  { key: 'public_safety', label: 'catSafety' },
  { key: 'garbage', label: 'catGarbage' },
  { key: 'environment', label: 'catEnvironment' },
]

const TOPICS = [
  { key: '',            label: 'topicAll' },
  { key: 'water',       label: 'topicWater' },
  { key: 'garbage',     label: 'topicGarbage' },
  { key: 'roads',       label: 'topicRoads' },
  { key: 'electricity', label: 'topicElectricity' },
  { key: 'noise',       label: 'topicNoise' },
  { key: 'safety',      label: 'topicSafety' },
  { key: 'other',       label: 'topicOther' },
]

// ── WardSheet ──────────────────────────────────────────────────────────────
function WardSheet({ open, onClose, onApply, initialMuni, initialWard, lang }) {
  const [muni, setMuni]           = useState(initialMuni || '')
  const [ward, setWard]           = useState(initialWard || '')
  const [geoStatus, setGeoStatus] = useState(null) // null | 'loading' | 'notfound' | 'failed'
  const overlayRef = useRef(null)

  // Sync when sheet reopens with an existing filter
  useEffect(() => {
    if (open) {
      setMuni(initialMuni || '')
      setWard(initialWard || '')
      setGeoStatus(null)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  const handleFindByLocation = async () => {
    setGeoStatus('loading')
    let coords
    try {
      coords = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          reject,
          { timeout: 10000 }
        )
      })
    } catch {
      setMuni('')
      setWard('')
      setGeoStatus('failed')
      return
    }
    // Lazy-load wards data only now
    let geojson
    try {
      const res = await fetch('/valley-wards.json')
      geojson = await res.json()
    } catch {
      setMuni('')
      setWard('')
      setGeoStatus('failed')
      return
    }
    const result = findWard(coords.lat, coords.lng, geojson)
    if (!result) {
      setMuni('')
      setWard('')
      setGeoStatus('notfound')
      return
    }
    setGeoStatus(null)
    setMuni(result.municipality)
    setWard(String(result.ward))
  }

  const muniEntry  = MUNICIPALITIES.find(m => m.en === muni)
  const wardCount  = muniEntry ? muniEntry.wards : 0

  const handleApply = () => {
    onApply({ muni, ward })
    onClose()
  }

  if (!open) return null

  return (
    <>
      {/* Backdrop */}
      <div
        ref={overlayRef}
        className="fixed inset-0 z-[1200] bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet / dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('wardSheet', lang)}
        className={[
          'fixed z-[1201] bg-sadak-card border border-sadak-border shadow-xl',
          // Mobile: bottom sheet with max-height and scroll
          'bottom-0 left-0 right-0 rounded-t-2xl',
          'max-h-[85vh] overflow-y-auto',
          // Desktop: centred dialog
          'md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:right-auto md:w-[400px] md:rounded-2xl',
          'md:max-h-[90vh]',
        ].join(' ')}
      >
        {/* Handle (mobile) */}
        <div className="flex justify-center pt-3 pb-1 md:hidden">
          <div className="w-10 h-1 rounded-full bg-sadak-border" />
        </div>

        <div
          className="px-5 pt-2 md:pt-5 space-y-4"
          style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-sadak-text">{t('wardSheet', lang)}</h2>
            <button
              onClick={onClose}
              aria-label={t('close', lang)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-sadak-muted hover:bg-sadak-tint transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Find by location */}
          <button
            onClick={handleFindByLocation}
            disabled={geoStatus === 'loading'}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-sadak-border text-sadak-text text-sm font-medium hover:bg-sadak-tint transition-colors disabled:opacity-60"
          >
            {geoStatus === 'loading'
              ? <Loader2 size={16} className="animate-spin text-sadak-brand" />
              : <MapPin size={16} className="text-sadak-brand" />
            }
            {geoStatus === 'loading'
              ? t('findingWard', lang)
              : t('findWardByLocation', lang)
            }
          </button>

          {/* Geo error messages */}
          {geoStatus === 'failed' && (
            <p className="text-sm text-sadak-muted bg-sadak-tint rounded-xl px-3 py-2">
              {t('wardLocationFailed', lang)}
            </p>
          )}
          {geoStatus === 'notfound' && (
            <p className="text-sm text-sadak-muted bg-sadak-tint rounded-xl px-3 py-2">
              {t('wardNotInList', lang)}
            </p>
          )}

          {/* Municipality select */}
          <div className="relative">
            <select
              value={muni}
              onChange={e => { setMuni(e.target.value); setWard('') }}
              className="w-full appearance-none pl-3 pr-9 py-3 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm focus:outline-none focus:ring-2 focus:ring-sadak-brand"
            >
              <option value="">{t('selectMunicipality', lang)}</option>
              {MUNICIPALITIES.map(m => (
                <option key={m.en} value={m.en}>
                  {lang === 'ne' ? m.ne : m.en}
                </option>
              ))}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sadak-muted" />
          </div>

          {/* Ward select */}
          <div className="relative">
            <select
              value={ward}
              onChange={e => setWard(e.target.value)}
              disabled={!muni}
              className="w-full appearance-none pl-3 pr-9 py-3 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm focus:outline-none focus:ring-2 focus:ring-sadak-brand disabled:opacity-50"
            >
              <option value="">{t('allWards', lang)}</option>
              {muni && Array.from({ length: wardCount }, (_, i) => i + 1).map(w => (
                <option key={w} value={String(w)}>
                  {lang === 'ne' ? `वडा ${w}` : `Ward ${w}`}
                </option>
              ))}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sadak-muted" />
          </div>

          {/* Apply button */}
          <button
            onClick={handleApply}
            disabled={!muni}
            className="w-full py-3 rounded-xl bg-sadak-brand text-white text-sm font-semibold transition-opacity disabled:opacity-40 hover:opacity-90"
          >
            {t('showProblems', lang)}
          </button>
        </div>
      </div>
    </>
  )
}

export default function Explore() {
  const { lang } = useSettings()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()

  const tab      = searchParams.get('tab')      || 'latest'
  const category = searchParams.get('category') || ''
  const topic    = searchParams.get('topic')    || ''
  const q        = searchParams.get('q')        || ''
  const type     = searchParams.get('type')     || 'all'

  // Ward filter — read from URL; validate against known municipalities
  const rawMuni = searchParams.get('muni') || ''
  const rawWard = searchParams.get('ward') || ''
  const validMuni = MUNICIPALITIES.some(m => m.en === rawMuni) ? rawMuni : ''
  const muniEntry = MUNICIPALITIES.find(m => m.en === validMuni)
  const muniWardCount = muniEntry ? muniEntry.wards : 0
  const parsedWard = validMuni && rawWard && /^[0-9]+$/.test(rawWard) ? parseInt(rawWard, 10) : 0
  const validWard = (parsedWard >= 1 && parsedWard <= muniWardCount) ? String(parsedWard) : ''
  const activeMuni = validMuni
  const activeWard = validWard

  const [items, setItems]             = useState([])
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState(null)
  const [skip, setSkip]               = useState(0)
  const [hasMore, setHasMore]         = useState(false)
  const [geoPos, setGeoPos]           = useState(null)
  const [geoDenied, setGeoDenied]     = useState(false)
  const [geoLoading, setGeoLoading]   = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [wardSheetOpen, setWardSheetOpen] = useState(false)

  // Reset and re-fetch when tab/filters change
  useEffect(() => {
    setItems([])
    setSkip(0)
    setError(null)
    setHasMore(false)
    if (tab === 'nearby' && !geoPos && !geoDenied) {
      setGeoLoading(true)
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGeoPos({
            lat: parseFloat(pos.coords.latitude.toFixed(3)),
            lng: parseFloat(pos.coords.longitude.toFixed(3)),
          })
          setGeoLoading(false)
        },
        () => { setGeoDenied(true); setGeoLoading(false) }
      )
    }
  }, [tab, category, topic, q, type, activeMuni, activeWard]) // eslint-disable-line react-hooks/exhaustive-deps

  const fetchItems = useCallback(async (currentSkip, append) => {
    if (tab === 'nearby' && !geoPos) return
    if (tab === 'nearby' && geoDenied) return
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError(null)

    // When a ward filter is active, reports are never fetched
    const wardFilterActive = !!activeMuni

    try {
      const baseReportParams = {
        sort: tab, skip: currentSkip, limit: 10, public_only: true,
      }
      if (q) baseReportParams.q = q
      if (tab === 'nearby' && geoPos) {
        baseReportParams.lat = geoPos.lat
        baseReportParams.lng = geoPos.lng
      }

      const basePostParams = {
        sort: tab, skip: currentSkip, limit: 10,
      }
      if (q) basePostParams.q = q
      if (tab === 'nearby' && geoPos) {
        basePostParams.lat = geoPos.lat
        basePostParams.lng = geoPos.lng
      }
      if (activeMuni) basePostParams.municipality = activeMuni
      if (activeWard) basePostParams.ward = activeWard

      let newItems = []
      let newHasMore = false

      if (type === 'reports') {
        if (wardFilterActive) {
          // Reports have no ward — show nothing
          newItems = []
          newHasMore = false
        } else {
          if (category) baseReportParams.category = category
          const res = await getExploreReports(baseReportParams)
          const data = res.data
          newHasMore = data.length === 10
          newItems = data.map(r => ({ kind: 'report', data: r }))
        }
      } else if (type === 'posts') {
        if (topic) basePostParams.topic = topic
        const res = await getPosts(basePostParams)
        const data = res.data
        newHasMore = data.length === 10
        newItems = data.map(p => ({ kind: 'post', data: p }))
      } else if (type === 'unsolved') {
        if (topic) basePostParams.topic = topic
        const res = await getPosts({ ...basePostParams, solved: false })
        const data = res.data
        newHasMore = data.length === 10
        newItems = data.map(p => ({ kind: 'post', data: p }))
      } else if (type === 'solved') {
        if (topic) basePostParams.topic = topic
        const res = await getPosts({ ...basePostParams, solved: true })
        const data = res.data
        newHasMore = data.length === 10
        newItems = data.map(p => ({ kind: 'post', data: p }))
      } else {
        // type === 'all' — when ward filter active, only fetch posts
        if (wardFilterActive) {
          const postRes = await getPosts(basePostParams)
          const posts = postRes.data
          newHasMore = posts.length === 10
          newItems = posts.map(p => ({ kind: 'post', data: p }))
        } else {
          const [reportRes, postRes] = await Promise.all([
            getExploreReports(baseReportParams),
            getPosts(basePostParams),
          ])
          const reports = reportRes.data
          const posts   = postRes.data
          newHasMore = reports.length === 10 || posts.length === 10
          const merged = [
            ...reports.map(r => ({ kind: 'report', data: r })),
            ...posts.map(p => ({ kind: 'post', data: p })),
          ]
          merged.sort((a, b) => {
            const ta = new Date(a.data.created_at).getTime()
            const tb = new Date(b.data.created_at).getTime()
            return tb - ta
          })
          newItems = merged
        }
      }

      setHasMore(newHasMore)
      if (append) setItems(prev => [...prev, ...newItems])
      else setItems(newItems)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [tab, category, topic, q, type, geoPos, geoDenied, activeMuni, activeWard])

  useEffect(() => { fetchItems(skip, false) }, [fetchItems]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadMore = () => {
    const newSkip = skip + 10
    setSkip(newSkip)
    fetchItems(newSkip, true)
  }

  const handleUpvote = async (reportId) => {
    if (!isLoggedIn) { navigate('/login'); return }
    try {
      const res = await upvoteReport(reportId)
      setItems(prev => prev.map(item =>
        item.kind === 'report' && item.data.id === reportId
          ? { ...item, data: { ...res.data, has_upvoted: true } }
          : item
      ))
    } catch {}
  }

  const setParam = (key, val) => {
    const p = new URLSearchParams(searchParams)
    if (val) p.set(key, val)
    else p.delete(key)
    if (key !== 'tab') p.delete('skip')
    setSearchParams(p, { replace: true })
  }

  const applyWardFilter = ({ muni, ward }) => {
    const p = new URLSearchParams(searchParams)
    if (muni) {
      p.set('muni', muni)
    } else {
      p.delete('muni')
    }
    if (ward) {
      p.set('ward', ward)
    } else {
      p.delete('ward')
    }
    p.delete('skip')
    setSearchParams(p, { replace: true })
  }

  const clearWardFilter = () => {
    const p = new URLSearchParams(searchParams)
    p.delete('muni')
    p.delete('ward')
    p.delete('skip')
    setSearchParams(p, { replace: true })
  }

  // Second chip row: topics for post-type filters, categories for reports
  const showTopicChips    = type === 'posts' || type === 'unsolved' || type === 'solved'
  const showCategoryChips = type === 'reports'

  return (
    <div className="min-h-screen bg-sadak-page">
      <TopBar />
      <div className="max-w-[944px] mx-auto px-4 pt-3 pb-24 md:pb-8">
        {/* Header — visually hidden, kept for screen readers */}
        <div className="mb-2">
          <h1 className="sr-only">{t('exploreTitle', lang)}</h1>
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          {/* Left column */}
          <div className="flex-1 min-w-0">
            {/* Search + ward button — single row */}
            <div className="flex items-center gap-2 mb-3">
              <div className="relative min-w-[120px] flex-1">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-sadak-muted pointer-events-none" />
                <input
                  type="search"
                  aria-label={t('exploreSearchPlaceholder', lang)}
                  placeholder={t('exploreSearchPlaceholder', lang)}
                  value={q}
                  onChange={e => setParam('q', e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 border border-sadak-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sadak-brand bg-sadak-card text-sadak-text placeholder:text-sadak-muted min-h-[44px]"
                />
              </div>
              <button
                onClick={() => setWardSheetOpen(true)}
                aria-label={activeMuni
                  ? wardLabel(activeMuni, activeWard ? Number(activeWard) : null, lang)
                  : t('chooseWard', lang)
                }
                className={[
                  'flex items-center gap-2 px-3 rounded-xl text-sm font-medium border transition-colors min-h-[44px] shrink min-w-0',
                  activeMuni
                    ? 'bg-sadak-brand text-white border-transparent'
                    : 'bg-sadak-card border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand',
                ].join(' ')}
              >
                <MapPin size={15} className={`${activeMuni ? 'text-white' : 'text-sadak-muted'} shrink-0`} />
                <span className="truncate">
                  {activeMuni
                    ? (activeWard
                        ? (lang === 'ne' ? `वडा ${activeWard}` : `Ward ${activeWard}`)
                        : (() => {
                            const entry = MUNICIPALITIES.find(m => m.en === activeMuni)
                            return entry ? (lang === 'ne' ? entry.ne : entry.en) : activeMuni
                          })()
                      )
                    : t('chooseWard', lang)
                  }
                </span>
              </button>
              {activeMuni && (
                <button
                  onClick={clearWardFilter}
                  aria-label={t('close', lang)}
                  className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-sadak-border text-sadak-muted hover:bg-sadak-tint transition-colors shrink-0"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Composer */}
            <ExploreComposer />

            {/* Sort control + type filter chips — single scrollable row */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-3 no-scrollbar">
              {/* Sort select */}
              <div className="flex items-center gap-1.5 shrink-0 min-h-[44px]">
                <ArrowUpDown size={15} className="text-sadak-muted shrink-0" aria-hidden="true" />
                <div className="relative">
                  <select
                    value={tab}
                    onChange={e => setParam('tab', e.target.value)}
                    aria-label={t('sortByLabel', lang)}
                    className="appearance-none pl-2 pr-7 py-2 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm font-medium focus:outline-none focus:ring-2 focus:ring-sadak-brand cursor-pointer min-h-[44px]"
                  >
                    {TABS.map(tabKey => (
                      <option key={tabKey} value={tabKey}>
                        {t('tab' + tabKey.charAt(0).toUpperCase() + tabKey.slice(1), lang)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-sadak-muted" />
                </div>
              </div>
              {/* Divider */}
              <div className="border-l border-sadak-border h-6 shrink-0" aria-hidden="true" />
              {/* Type filter chips */}
              {TYPE_FILTERS.map(tf => (
                <button key={tf.key} onClick={() => setParam('type', tf.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors min-h-[44px] shrink-0 ${
                    type === tf.key
                      ? 'bg-sadak-brand text-white'
                      : 'bg-sadak-card border border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand'
                  }`}>
                  {t(tf.label, lang)}
                </button>
              ))}
            </div>

            {/* Ward-filter note: shown when a ward is active and type is 'reports' */}
            {activeMuni && type === 'reports' && (
              <div className="text-sm text-sadak-muted bg-sadak-tint rounded-xl px-3 py-2.5 mb-3">
                {t('wardFilterPostsOnly', lang)}
              </div>
            )}

            {/* Second chip row: topic or category */}
            {showTopicChips && (
              <div className="flex gap-2 overflow-x-auto pb-2 mb-4 no-scrollbar">
                {TOPICS.map(tp => (
                  <button key={tp.key} onClick={() => setParam('topic', tp.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                      topic === tp.key
                        ? 'bg-sadak-brand text-white'
                        : 'bg-sadak-card border border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand'
                    }`}>
                    {t(tp.label, lang)}
                  </button>
                ))}
              </div>
            )}
            {showCategoryChips && (
              <div className="flex gap-2 overflow-x-auto pb-2 mb-4 no-scrollbar">
                {CATEGORIES.map(cat => (
                  <button key={cat.key} onClick={() => setParam('category', cat.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                      category === cat.key
                        ? 'bg-sadak-brand text-white'
                        : 'bg-sadak-card border border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand'
                    }`}>
                    {t(cat.label, lang)}
                  </button>
                ))}
              </div>
            )}

            {/* Nearby denied */}
            {tab === 'nearby' && geoDenied && (
              <div className="text-sm text-sadak-muted bg-sadak-tint rounded-xl p-3 mb-4">
                {t('locationDenied', lang)}
              </div>
            )}

            {/* Nearby — waiting for location */}
            {tab === 'nearby' && geoLoading && !geoDenied && (
              <div className="text-center py-12 text-sadak-muted text-sm">{t('loading', lang)}</div>
            )}

            {/* Feed */}
            {loading && !loadingMore && (
              <div className="text-center py-12 text-sadak-muted text-sm">{t('loading', lang)}</div>
            )}
            {error && (
              <div className="text-center py-12">
                <p className="text-sadak-muted text-sm mb-3">{t('connectionError', lang)}</p>
                <button onClick={() => fetchItems(0, false)}
                  className="text-sadak-brand font-medium text-sm hover:underline">
                  {t('retry', lang)}
                </button>
              </div>
            )}
            {!loading && !error && items.length === 0 && !(tab === 'nearby' && (geoDenied || geoLoading)) && !(activeMuni && type === 'reports') && (
              <div className="text-center py-12 text-sadak-muted text-sm">
                {activeMuni
                  ? t('noPostsInWard', lang)
                  : (type === 'reports'
                      ? t('noReportsExplore', lang)
                      : t('exploreEmptyPosts', lang))
                }
              </div>
            )}

            {/* On mobile: negative horizontal margin so cards bleed to screen edge.
                On md+: no negative margin, cards render with their own rounded/bordered style. */}
            <div className="-mx-4 md:mx-0 flex flex-col gap-2 md:gap-3">
              {items.map((item) =>
                item.kind === 'post' ? (
                  <PostCard key={`post-${item.data.id}`} post={item.data} lang={lang} />
                ) : (
                  <ExploreCard
                    key={`report-${item.data.id}`}
                    report={item.data}
                    lang={lang}
                    onUpvote={handleUpvote}
                  />
                )
              )}
            </div>

            {hasMore && !loadingMore && (
              <button onClick={handleLoadMore}
                className="w-full py-3 border border-sadak-border rounded-xl text-sm text-sadak-muted hover:bg-sadak-tint hover:text-sadak-brand transition-colors font-medium mt-2">
                {t('loadMore', lang)}
              </button>
            )}
            {loadingMore && (
              <div className="text-center py-4 text-sadak-muted text-sm">{t('loading', lang)}</div>
            )}
          </div>

          {/* Right column — desktop only */}
          <div className="hidden md:block w-72 shrink-0">
            <WeeklyStats lang={lang} />
          </div>
        </div>
      </div>

      {/* Ward filter sheet */}
      <WardSheet
        open={wardSheetOpen}
        onClose={() => setWardSheetOpen(false)}
        onApply={applyWardFilter}
        initialMuni={activeMuni}
        initialWard={activeWard}
        lang={lang}
      />
    </div>
  )
}
