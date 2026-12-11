import { useState, useEffect, useCallback } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { getExploreReports } from '../api/explore'
import { upvoteReport } from '../api/reports'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { t } from '../i18n'
import ExploreCard from '../components/explore/ExploreCard'
import WeeklyStats from '../components/explore/WeeklyStats'
import TopBar from '../components/TopBar'

const TABS = ['latest', 'nearby', 'popular']
const CATEGORIES = [
  { key: '', label: 'catAll' },
  { key: 'roads', label: 'catRoads' },
  { key: 'streetlights_property', label: 'catStreetlights' },
  { key: 'public_safety', label: 'catSafety' },
  { key: 'garbage', label: 'catGarbage' },
  { key: 'environment', label: 'catEnvironment' },
]

export default function Explore() {
  const { lang } = useSettings()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { isLoggedIn, user } = useAuth()

  const tab = searchParams.get('tab') || 'latest'
  const category = searchParams.get('category') || ''
  const q = searchParams.get('q') || ''

  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [skip, setSkip] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [geoPos, setGeoPos] = useState(null)
  const [geoDenied, setGeoDenied] = useState(false)
  const [geoLoading, setGeoLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  // Reset and re-fetch when tab/category/q changes
  useEffect(() => {
    setReports([])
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
  }, [tab, category, q]) // eslint-disable-line react-hooks/exhaustive-deps

  const fetchReports = useCallback(async (currentSkip, append) => {
    if (tab === 'nearby' && !geoPos) return
    if (tab === 'nearby' && geoDenied) return
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError(null)
    try {
      const params = { sort: tab, skip: currentSkip, limit: 10, public_only: true }
      if (category) params.category = category
      if (q) params.q = q
      if (tab === 'nearby' && geoPos) {
        params.lat = geoPos.lat
        params.lng = geoPos.lng
      }
      const res = await getExploreReports(params)
      const data = res.data
      setHasMore(data.length === 10)
      if (append) setReports(prev => [...prev, ...data])
      else setReports(data)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [tab, category, q, geoPos])

  useEffect(() => { fetchReports(skip, false) }, [fetchReports]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadMore = () => {
    const newSkip = skip + 10
    setSkip(newSkip)
    fetchReports(newSkip, true)
  }

  const handleUpvote = async (reportId) => {
    if (!isLoggedIn) { navigate('/login'); return }
    try {
      const res = await upvoteReport(reportId)
      setReports(prev => prev.map(r => r.id === reportId ? { ...res.data, has_upvoted: true } : r))
    } catch {}
  }

  const setParam = (key, val) => {
    const p = new URLSearchParams(searchParams)
    if (val) p.set(key, val)
    else p.delete(key)
    if (key !== 'tab') p.delete('skip')
    setSearchParams(p, { replace: true })
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 py-6 pb-24 md:pb-8">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#111111]">{t('exploreTitle', lang)}</h1>
        <p className="text-[#4B5563] text-sm mt-1">{t('exploreSubtitle', lang)}</p>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Left column */}
        <div className="flex-1 min-w-0">
          {/* Search + Report button */}
          {/* Phone: search full width, button full width below; Desktop: search full width only (button moves to prompt card) */}
          <div className="flex flex-col md:flex-row gap-2 mb-4">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4B5563]" />
              <input
                type="search"
                placeholder={t('exploreSearch', lang)}
                value={q}
                onChange={e => setParam('q', e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 border border-[#E4E2DD] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C] bg-white"
              />
            </div>
            {/* Phone-only full-width report button */}
            <button
              onClick={() => navigate('/report/new')}
              className="md:hidden w-full bg-[#C2410C] text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-[#111111] transition-colors"
            >
              {t('exploreReportBtn', lang)}
            </button>
          </div>

          {/* Desktop: What did you notice today box — includes Report button and user initial avatar */}
          <div className="hidden md:flex items-center gap-3 p-4 bg-[#F4ECE6] rounded-2xl mb-4 border border-[#E4E2DD] hover:bg-[#EADDD4] transition-colors">
            {/* User initial avatar or grey placeholder */}
            {isLoggedIn && user?.name ? (
              <div className="w-9 h-9 rounded-full bg-[#C2410C] flex items-center justify-center text-white text-xs font-bold shrink-0">
                {(user.name.trim()[0] || '?').toUpperCase()}
              </div>
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#D1D5DB] flex items-center justify-center shrink-0" />
            )}
            <span
              className="text-[#4B5563] text-sm flex-1 cursor-pointer"
              onClick={() => navigate('/report/new')}
            >
              {t('whatDidYouNotice', lang)}
            </span>
            <button
              onClick={() => navigate('/report/new')}
              className="bg-[#C2410C] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#111111] transition-colors whitespace-nowrap shrink-0"
            >
              {t('exploreReportBtn', lang)}
            </button>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mb-4 border-b border-[#E4E2DD]">
            {TABS.map(tabKey => (
              <button key={tabKey} onClick={() => setParam('tab', tabKey)}
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  tab === tabKey ? 'text-[#C2410C] border-b-2 border-[#C2410C]' : 'text-[#4B5563] hover:text-[#111111]'
                }`}>
                {t('tab' + tabKey.charAt(0).toUpperCase() + tabKey.slice(1), lang)}
              </button>
            ))}
          </div>

          {/* Category chips */}
          <div className="flex gap-2 overflow-x-auto pb-2 mb-4 no-scrollbar">
            {CATEGORIES.map(cat => (
              <button key={cat.key} onClick={() => setParam('category', cat.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  category === cat.key
                    ? 'bg-[#C2410C] text-white'
                    : 'bg-white border border-[#E4E2DD] text-[#4B5563] hover:border-[#C2410C] hover:text-[#C2410C]'
                }`}>
                {t(cat.label, lang)}
              </button>
            ))}
          </div>

          {/* Nearby denied message */}
          {tab === 'nearby' && geoDenied && (
            <div className="text-sm text-[#4B5563] bg-[#F4ECE6] rounded-xl p-3 mb-4">
              {t('locationDenied', lang)}
            </div>
          )}

          {/* Nearby — waiting for location */}
          {tab === 'nearby' && geoLoading && !geoDenied && (
            <div className="text-center py-12 text-[#4B5563] text-sm">{t('loading', lang)}</div>
          )}

          {/* Feed */}
          {loading && !loadingMore && (
            <div className="text-center py-12 text-[#4B5563] text-sm">{t('loading', lang)}</div>
          )}
          {error && (
            <div className="text-center py-12">
              <p className="text-[#4B5563] text-sm mb-3">{t('connectionError', lang)}</p>
              <button onClick={() => fetchReports(0, false)}
                className="text-[#C2410C] font-medium text-sm hover:underline">
                {t('retry', lang)}
              </button>
            </div>
          )}
          {!loading && !error && reports.length === 0 && !(tab === 'nearby' && (geoDenied || geoLoading)) && (
            <div className="text-center py-12 text-[#4B5563] text-sm">
              {t('noReportsExplore', lang)}
            </div>
          )}
          {reports.map(report => (
            <ExploreCard key={report.id} report={report} lang={lang} onUpvote={handleUpvote} />
          ))}
          {hasMore && !loadingMore && (
            <button onClick={handleLoadMore}
              className="w-full py-3 border border-[#E4E2DD] rounded-xl text-sm text-[#4B5563] hover:bg-[#F4ECE6] hover:text-[#C2410C] transition-colors font-medium mt-2">
              {t('loadMore', lang)}
            </button>
          )}
          {loadingMore && (
            <div className="text-center py-4 text-[#4B5563] text-sm">{t('loading', lang)}</div>
          )}
        </div>

        {/* Right column — desktop only */}
        <div className="hidden md:block w-72 shrink-0">
          <WeeklyStats lang={lang} />
        </div>
      </div>
    </div>
    </div>
  )
}
