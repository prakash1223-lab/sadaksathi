/**
 * PublicProfile.jsx — Public-facing user profile at /u/:publicId
 *
 * Layout:
 *   Phone:   TopBar + sticky back header, hero card (avatar, name, joined,
 *            stats boxes), tabs card (Reports | Posts | Suggestions).
 *   Desktop (lg+): max-w-[1080px] centered, left 340px hero, right tabs.
 *
 * States:
 *   loading  → spinner (+ "waking up" note after 6s)
 *   404      → "Profile not found" + Back to Explore
 *   error    → "Could not load" + Try again
 *   private  → lock icon, Nepali/English text, Back to Explore
 *   ok       → main content
 */

import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ChevronLeft,
  Calendar,
  Lock,
  Eye,
  ThumbsUp,
  Loader2,
} from 'lucide-react'
import TopBar from '../components/TopBar'
import Avatar from '../components/Avatar'
import { getPublicProfile, getPublicProfileList } from '../api/publicProfile'
import { useSettings } from '../context/SettingsContext'
import { t } from '../i18n'
import { timeAgo, formatMonthYear } from '../utils/time'
import { getPhotoUrl } from '../utils/photo'
import { CATEGORIES, LEGACY_TYPE_MAP } from '../constants/categories'

// ── Helpers ───────────────────────────────────────────────────────────────────

function toNe(n) {
  return String(n).replace(/\d/g, (c) => '०१२३४५६७८९'[c])
}

function fmt(n, lang) {
  return lang === 'ne' ? toNe(n) : String(n)
}

function getCategoryLabel(item, lang) {
  const catKey = item.category || (LEGACY_TYPE_MAP[item.damage_type] && LEGACY_TYPE_MAP[item.damage_type][0]) || ''
  const subKey = item.subcategory || (LEGACY_TYPE_MAP[item.damage_type] && LEGACY_TYPE_MAP[item.damage_type][1]) || ''
  const cat = CATEGORIES[catKey]
  if (!cat) {
    return (item.damage_type || item.category || '').replace(/_/g, ' ')
  }
  if (subKey) {
    const sub = cat.subtypes && cat.subtypes.find((s) => s.key === subKey)
    if (sub) return lang === 'ne' ? sub.labelNp : sub.labelEn
  }
  return lang === 'ne' ? cat.labelNp : cat.labelEn
}

const STATUS_STYLE = {
  pending:     { bg: 'bg-[#FDE7E5]', text: 'text-[#B42318]', label: { en: 'Open',        ne: 'खुला' } },
  in_progress: { bg: 'bg-[#FFF1CC]', text: 'text-[#7A5200]', label: { en: 'In progress',  ne: 'प्रक्रियामा' } },
  fixed:       { bg: 'bg-[#F0FDF4]', text: 'text-[#15803D]', label: { en: 'Fixed',        ne: 'समाधान' } },
}

function StatusBadge({ status, lang }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE.pending
  return (
    <span className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>
      {s.label[lang] || s.label.en}
    </span>
  )
}

const TOPIC_KEYS = {
  water:       'topicWater',
  garbage:     'topicGarbage',
  roads:       'topicRoads',
  electricity: 'topicElectricity',
  noise:       'topicNoise',
  safety:      'topicSafety',
  other:       'topicOther',
}

// ── Shared card ───────────────────────────────────────────────────────────────
function Card({ children, className = '' }) {
  return (
    <div className={`bg-sadak-card border border-sadak-border rounded-2xl overflow-hidden ${className}`}>
      {children}
    </div>
  )
}

// ── Stat box ──────────────────────────────────────────────────────────────────
function StatBox({ value, label, lang }) {
  return (
    <div className="bg-sadak-tint rounded-xl p-3 text-center">
      <p className="text-2xl font-bold text-[#C2410C]">{fmt(value, lang)}</p>
      <p className="text-xs text-sadak-muted mt-0.5">{label}</p>
    </div>
  )
}

// ── Reports tab row ───────────────────────────────────────────────────────────
function ReportRow({ item, lang }) {
  const photoUrl = getPhotoUrl(item.photo_url)
  return (
    <Link
      to={`/reports/${item.id}`}
      className="flex items-start gap-3 px-5 py-3.5 hover:bg-sadak-tint transition-colors"
    >
      <div className="w-[72px] h-[72px] rounded-lg overflow-hidden shrink-0 bg-sadak-tint border border-sadak-border">
        {photoUrl ? (
          <img src={photoUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-sadak-tint" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <p className="text-sm font-medium text-sadak-text leading-snug">
            {getCategoryLabel(item, lang)}
          </p>
          <StatusBadge status={item.status} lang={lang} />
        </div>
        {item.area_name && (
          <p className="text-xs text-sadak-muted mt-0.5 truncate">{item.area_name}</p>
        )}
        <p className="text-xs text-sadak-muted mt-0.5">{timeAgo(item.created_at, lang)}</p>
      </div>
    </Link>
  )
}

// ── Posts tab row ─────────────────────────────────────────────────────────────
function PostRow({ item, lang }) {
  const topicKey = item.topic && TOPIC_KEYS[item.topic]
  return (
    <Link
      to={`/posts/${item.id}`}
      className="flex flex-col gap-1 px-5 py-3.5 hover:bg-sadak-tint transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        {topicKey && (
          <span className="inline-block bg-sadak-tint text-sadak-brand border border-sadak-border rounded-full px-2.5 py-0.5 text-xs font-medium">
            {t(topicKey, lang)}
          </span>
        )}
        {item.is_solved && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] px-2 py-0.5 rounded-full">
            {t('publicProfileSolvedLabel', lang)}
          </span>
        )}
      </div>
      <p className="text-sm text-sadak-text leading-snug line-clamp-3">{item.text}</p>
      <div className="flex items-center gap-2 mt-0.5">
        {item.area_name && (
          <span className="text-xs text-sadak-muted truncate">{item.area_name}</span>
        )}
        <span className="text-xs text-sadak-muted">·</span>
        <span className="text-xs text-sadak-muted">{timeAgo(item.created_at, lang)}</span>
      </div>
    </Link>
  )
}

// ── Suggestions tab row ───────────────────────────────────────────────────────
function SuggestionRow({ item, lang }) {
  const postSnippet = item.post_text
    ? item.post_text.length > 60
      ? item.post_text.slice(0, 60) + '…'
      : item.post_text
    : ''
  return (
    <Link
      to={`/posts/${item.post_id}`}
      className="flex flex-col gap-1 px-5 py-3.5 hover:bg-sadak-tint transition-colors"
    >
      {postSnippet && (
        <p className="text-xs text-sadak-muted truncate">
          {t('publicProfileOnPost', lang).replace('{text}', postSnippet)}
        </p>
      )}
      <p className="text-sm text-sadak-text leading-snug line-clamp-3">{item.text}</p>
      <div className="flex items-center gap-1 mt-0.5">
        <ThumbsUp size={12} className="text-sadak-muted" />
        <span className="text-xs text-sadak-muted">
          {t('publicProfileHelpful', lang).replace('{n}', fmt(item.helpful_count ?? 0, lang))}
        </span>
        <span className="text-xs text-sadak-muted ml-1">·</span>
        <span className="text-xs text-sadak-muted ml-1">{timeAgo(item.created_at, lang)}</span>
      </div>
    </Link>
  )
}

// ── Tab content ───────────────────────────────────────────────────────────────
function TabContent({ publicId, tab, lang }) {
  const [items, setItems]     = useState(null)   // null = not yet loaded
  const [total, setTotal]     = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError]     = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  // Load on first render of this tab
  useEffect(() => {
    if (items !== null) return   // already loaded
    setLoading(true)
    setError(false)
    getPublicProfileList(publicId, tab, 0, 20)
      .then((res) => {
        if (!mounted.current) return
        setItems(res.data.items || [])
        setTotal(res.data.total || 0)
      })
      .catch(() => {
        if (!mounted.current) return
        setError(true)
      })
      .finally(() => {
        if (!mounted.current) return
        setLoading(false)
      })
  }, [publicId, tab, items])

  const loadMore = useCallback(() => {
    if (loadingMore || !items) return
    setLoadingMore(true)
    getPublicProfileList(publicId, tab, items.length, 20)
      .then((res) => {
        if (!mounted.current) return
        setItems((prev) => [...prev, ...(res.data.items || [])])
        setTotal(res.data.total || 0)
      })
      .catch(() => {})
      .finally(() => {
        if (!mounted.current) return
        setLoadingMore(false)
      })
  }, [publicId, tab, items, loadingMore])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 size={22} className="animate-spin text-[#C2410C]" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="px-5 py-6 text-center">
        <p className="text-sm text-sadak-muted">{t('connectionError', lang)}</p>
      </div>
    )
  }

  if (!items) return null

  const emptyKey =
    tab === 'reports'     ? 'publicProfileNoReports'
    : tab === 'posts'     ? 'publicProfileNoPosts'
    : 'publicProfileNoSuggestions'

  return (
    <>
      {items.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-sadak-muted">{t(emptyKey, lang)}</p>
        </div>
      ) : (
        <div className="divide-y divide-sadak-border">
          {items.map((item) =>
            tab === 'reports' ? (
              <ReportRow key={item.id} item={item} lang={lang} />
            ) : tab === 'posts' ? (
              <PostRow key={item.id} item={item} lang={lang} />
            ) : (
              <SuggestionRow key={item.id} item={item} lang={lang} />
            )
          )}
        </div>
      )}

      {/* Reports footnote */}
      {tab === 'reports' && (
        <div className="flex items-start gap-1.5 px-5 py-3 border-t border-sadak-border">
          <Eye size={13} className="text-sadak-muted mt-0.5 shrink-0" />
          <p className="text-xs text-sadak-muted">{t('publicProfileAnonNote', lang)}</p>
        </div>
      )}

      {/* Load more */}
      {items.length < total && (
        <div className="px-5 py-3 border-t border-sadak-border">
          <button
            onClick={loadMore}
            disabled={loadingMore}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 text-sm font-medium text-[#C2410C] dark:text-[#FB923C] hover:text-[#111111] transition-colors disabled:opacity-60"
          >
            {loadingMore
              ? <Loader2 size={16} className="animate-spin" />
              : t('publicProfileLoadMore', lang)}
          </button>
        </div>
      )}
    </>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function PublicProfile() {
  const { publicId } = useParams()
  const navigate     = useNavigate()
  const { lang }     = useSettings()

  const [profile, setProfile]       = useState(null)
  const [status, setStatus]         = useState('loading')   // loading | ok | private | 404 | error
  const [activeTab, setActiveTab]   = useState('reports')
  const [showWakeUp, setShowWakeUp] = useState(false)

  // "Waking up" note after 6 s
  useEffect(() => {
    if (status !== 'loading') return
    const timer = setTimeout(() => setShowWakeUp(true), 6000)
    return () => clearTimeout(timer)
  }, [status])

  useEffect(() => {
    setStatus('loading')
    setProfile(null)
    setShowWakeUp(false)

    getPublicProfile(publicId)
      .then((res) => {
        if (res.data.private) {
          setStatus('private')
        } else {
          setProfile(res.data)
          setStatus('ok')
        }
      })
      .catch((err) => {
        if (err.response?.status === 404) {
          setStatus('404')
        } else {
          setStatus('error')
        }
      })
  }, [publicId])

  const handleBack = () => {
    if (window.history.length > 1) navigate(-1)
    else navigate('/explore')
  }

  // ── Font class for Nepali ──────────────────────────────────────────────────
  const muktaClass = lang === 'ne' ? "font-['Mukta']" : ''

  // ── Sticky mobile header ───────────────────────────────────────────────────
  const MobileHeader = (
    <div className="md:hidden sticky top-0 z-30 bg-sadak-card border-b border-sadak-border">
      <div className="flex items-center h-12 px-4 gap-2">
        <button
          onClick={handleBack}
          aria-label={t('back', lang)}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-sadak-muted hover:text-sadak-text transition-colors rounded-lg"
        >
          <ChevronLeft size={20} />
        </button>
        <span className="flex-1 text-sm font-semibold text-sadak-text truncate">
          {t('publicProfileTitle', lang)}
        </span>
      </div>
    </div>
  )

  // ── Loading ────────────────────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div className={`min-h-screen bg-sadak-page ${muktaClass}`}>
        <TopBar />
        {MobileHeader}
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 size={28} className="animate-spin text-[#C2410C]" />
          {showWakeUp && (
            <p className="text-sm text-sadak-muted text-center px-4">
              {t('publicProfileWakingUp', lang)}
            </p>
          )}
        </div>
      </div>
    )
  }

  // ── 404 ────────────────────────────────────────────────────────────────────
  if (status === '404') {
    return (
      <div className={`min-h-screen bg-sadak-page ${muktaClass}`}>
        <TopBar />
        {MobileHeader}
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center gap-4">
          <p className="text-base font-semibold text-sadak-text">
            {t('publicProfileNotFound', lang)}
          </p>
          <Link
            to="/explore"
            className="inline-flex items-center min-h-[44px] px-5 py-2 bg-[#C2410C] text-white text-sm font-medium rounded-xl hover:bg-[#111111] transition-colors"
          >
            {t('publicProfileBackExplore', lang)}
          </Link>
        </div>
      </div>
    )
  }

  // ── API error ──────────────────────────────────────────────────────────────
  if (status === 'error') {
    return (
      <div className={`min-h-screen bg-sadak-page ${muktaClass}`}>
        <TopBar />
        {MobileHeader}
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center gap-4">
          <p className="text-base font-semibold text-sadak-text">
            {t('publicProfileError', lang)}
          </p>
          <button
            onClick={() => { setStatus('loading'); getPublicProfile(publicId).then((res) => { if (res.data.private) { setStatus('private') } else { setProfile(res.data); setStatus('ok') } }).catch((err) => { setStatus(err.response?.status === 404 ? '404' : 'error') }) }}
            className="inline-flex items-center min-h-[44px] px-5 py-2 bg-[#C2410C] text-white text-sm font-medium rounded-xl hover:bg-[#111111] transition-colors"
          >
            {t('tryAgain', lang)}
          </button>
        </div>
      </div>
    )
  }

  // ── Private ────────────────────────────────────────────────────────────────
  if (status === 'private') {
    return (
      <div className={`min-h-screen bg-sadak-page ${muktaClass}`}>
        <TopBar />
        {MobileHeader}
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center gap-4 max-w-sm mx-auto">
          <div className="w-16 h-16 rounded-full bg-sadak-tint flex items-center justify-center">
            <Lock size={28} className="text-sadak-muted" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-sadak-text">
              {t('publicProfilePrivateTitle', lang)}
            </p>
            <p className="text-sm text-sadak-muted">
              {t('publicProfilePrivateDesc', lang)}
            </p>
            {lang !== 'ne' && (
              <p className="text-sm text-sadak-muted mt-1">
                यो व्यक्तिले आफ्नो प्रोफाइल नदेखाउने छनौट गर्नुभएको छ।
              </p>
            )}
          </div>
          <Link
            to="/explore"
            className="inline-flex items-center min-h-[44px] px-5 py-2 bg-[#C2410C] text-white text-sm font-medium rounded-xl hover:bg-[#111111] transition-colors"
          >
            {t('publicProfileBackExplore', lang)}
          </Link>
        </div>
      </div>
    )
  }

  // ── OK — main content ──────────────────────────────────────────────────────
  const { name, avatar_url, avatar_initials, joined, is_self, stats, counts } = profile

  // Build "Joined Month Year" string
  // joined is "YYYY-MM"; build a Date from it so formatMonthYear works
  let joinedStr = ''
  if (joined) {
    const dateFromYm = new Date(`${joined}-01T00:00:00Z`)
    const monthYear = formatMonthYear(dateFromYm, lang)
    joinedStr = t('publicProfileJoined', lang).replace('{date}', monthYear)
  }

  const tabList = [
    { key: 'reports',     labelKey: 'publicProfileTabReports',     count: counts?.reports ?? 0 },
    { key: 'posts',       labelKey: 'publicProfileTabPosts',        count: counts?.posts ?? 0 },
    { key: 'suggestions', labelKey: 'publicProfileTabSuggestions',  count: counts?.suggestions ?? 0 },
  ]

  // ── Hero card ──────────────────────────────────────────────────────────────
  const HeroCard = (
    <Card>
      <div className="p-5 flex flex-col items-center text-center">
        <Avatar
          url={avatar_url}
          initials={avatar_initials}
          size={90}
          variant="brand"
        />
        <h1 className="mt-3 text-xl font-bold text-sadak-text leading-tight">{name}</h1>
        {joinedStr && (
          <div className="flex items-center gap-1.5 mt-1.5 text-xs text-sadak-muted">
            <Calendar size={13} />
            <span>{joinedStr}</span>
          </div>
        )}

        {/* Stat boxes */}
        <div className="grid grid-cols-3 gap-2 w-full mt-4">
          <StatBox value={stats?.reports_posted ?? 0} label={t('publicProfileReportsPosted', lang)} lang={lang} />
          <StatBox value={stats?.reports_fixed   ?? 0} label={t('publicProfileReportsFixed', lang)}  lang={lang} />
          <StatBox value={stats?.helpful_votes    ?? 0} label={t('publicProfileHelpfulVotes', lang)}  lang={lang} />
        </div>

        {/* Edit profile button for own profile */}
        {is_self && (
          <Link
            to="/profile"
            className="mt-4 inline-flex items-center min-h-[44px] px-5 py-2 border border-sadak-border text-sm font-medium text-sadak-text rounded-xl hover:bg-sadak-tint transition-colors"
          >
            {t('editProfile', lang)}
          </Link>
        )}
      </div>
    </Card>
  )

  // ── Tabs card ──────────────────────────────────────────────────────────────
  const TabsCard = (
    <Card>
      {/* Tab bar */}
      <div className="flex border-b border-sadak-border">
        {tabList.map(({ key, labelKey, count }) => {
          const isActive = activeTab === key
          return (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={[
                'flex-1 min-h-[44px] flex items-center justify-center gap-1 text-sm font-medium transition-colors relative px-2',
                isActive
                  ? 'text-[#C2410C] dark:text-[#FB923C]'
                  : 'text-sadak-muted hover:text-sadak-text',
              ].join(' ')}
            >
              {t(labelKey, lang)}
              <span className={`text-xs ${isActive ? 'text-[#C2410C] dark:text-[#FB923C]' : 'text-sadak-muted'}`}>
                {fmt(count, lang)}
              </span>
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#C2410C] dark:bg-[#FB923C] rounded-t-full" />
              )}
            </button>
          )
        })}
      </div>

      {/* Tab body — lazy loaded */}
      <TabContent
        key={activeTab}
        publicId={publicId}
        tab={activeTab}
        lang={lang}
      />
    </Card>
  )

  return (
    <div className={`min-h-screen bg-sadak-page pb-24 ${muktaClass}`}>
      <TopBar />
      {MobileHeader}

      <div className="max-w-[1080px] mx-auto px-4 pt-5">
        {/* Mobile: stack hero then tabs */}
        <div className="flex flex-col gap-4 lg:hidden">
          {HeroCard}
          {TabsCard}
        </div>

        {/* Desktop: two columns */}
        <div className="hidden lg:flex lg:items-start lg:gap-6">
          <div className="w-[340px] shrink-0">
            {HeroCard}
          </div>
          <div className="flex-1 min-w-0">
            {TabsCard}
          </div>
        </div>
      </div>
    </div>
  )
}
