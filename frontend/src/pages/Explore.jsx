import { useState, useEffect, useCallback } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { getExploreReports } from '../api/explore'
import { getPosts } from '../api/posts'
import { upvoteReport } from '../api/reports'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { t } from '../i18n'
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

  const [items, setItems]             = useState([])
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState(null)
  const [skip, setSkip]               = useState(0)
  const [hasMore, setHasMore]         = useState(false)
  const [geoPos, setGeoPos]           = useState(null)
  const [geoDenied, setGeoDenied]     = useState(false)
  const [geoLoading, setGeoLoading]   = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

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
  }, [tab, category, topic, q, type]) // eslint-disable-line react-hooks/exhaustive-deps

  const fetchItems = useCallback(async (currentSkip, append) => {
    if (tab === 'nearby' && !geoPos) return
    if (tab === 'nearby' && geoDenied) return
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError(null)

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

      let newItems = []
      let newHasMore = false

      if (type === 'reports') {
        if (category) baseReportParams.category = category
        const res = await getExploreReports(baseReportParams)
        const data = res.data
        newHasMore = data.length === 10
        newItems = data.map(r => ({ kind: 'report', data: r }))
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
        // type === 'all' — fetch both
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

      setHasMore(newHasMore)
      if (append) setItems(prev => [...prev, ...newItems])
      else setItems(newItems)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [tab, category, topic, q, type, geoPos, geoDenied])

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

  // Second chip row: topics for post-type filters, categories for reports
  const showTopicChips    = type === 'posts' || type === 'unsolved' || type === 'solved'
  const showCategoryChips = type === 'reports'

  return (
    <div className="min-h-screen bg-sadak-page">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 py-6 pb-24 md:pb-8">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-sadak-text">{t('exploreTitle', lang)}</h1>
          <p className="text-sadak-muted text-sm mt-1">{t('exploreSubtitle', lang)}</p>
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          {/* Left column */}
          <div className="flex-1 min-w-0">
            {/* Search */}
            <div className="relative mb-4">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-sadak-muted" />
              <input
                type="search"
                placeholder={t('exploreSearch', lang)}
                value={q}
                onChange={e => setParam('q', e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 border border-sadak-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sadak-brand bg-sadak-card text-sadak-text placeholder:text-sadak-muted"
              />
            </div>

            {/* Composer */}
            <ExploreComposer />

            {/* Tabs */}
            <div className="flex gap-1 mb-4 border-b border-sadak-border">
              {TABS.map(tabKey => (
                <button key={tabKey} onClick={() => setParam('tab', tabKey)}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    tab === tabKey
                      ? 'text-sadak-brand border-b-2 border-sadak-brand'
                      : 'text-sadak-muted hover:text-sadak-text'
                  }`}>
                  {t('tab' + tabKey.charAt(0).toUpperCase() + tabKey.slice(1), lang)}
                </button>
              ))}
            </div>

            {/* Type filter chip row */}
            <div className="flex gap-2 overflow-x-auto pb-2 mb-3 no-scrollbar">
              {TYPE_FILTERS.map(tf => (
                <button key={tf.key} onClick={() => setParam('type', tf.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    type === tf.key
                      ? 'bg-sadak-brand text-white'
                      : 'bg-sadak-card border border-sadak-border text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand'
                  }`}>
                  {t(tf.label, lang)}
                </button>
              ))}
            </div>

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
            {!loading && !error && items.length === 0 && !(tab === 'nearby' && (geoDenied || geoLoading)) && (
              <div className="text-center py-12 text-sadak-muted text-sm">
                {type === 'reports'
                  ? t('noReportsExplore', lang)
                  : t('exploreEmptyPosts', lang)}
              </div>
            )}

            {items.map((item, idx) =>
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
    </div>
  )
}
