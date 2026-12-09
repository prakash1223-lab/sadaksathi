import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker } from 'react-leaflet'
import L from 'leaflet'
import {
  ArrowLeft, Share2, ThumbsUp, MapPin, Clock, User,
  MessageSquare, Star, CheckCircle, Circle, Copy, ExternalLink,
  ArrowRight, Trash2, ChevronDown, X,
} from 'lucide-react'
import {
  getReport, upvoteReport,
  getComments, addComment, deleteComment,
  getReviews, addReview,
} from '../api/reports'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { timeAgo, formatDate, formatDateTime } from '../utils/time'
import { getPhotoUrl } from '../utils/photo'
import { makeMapPin } from '../utils/mapPin'
import { CATEGORIES, getCategory, getSubtype } from '../constants/categories'
import { STATUS_BADGE } from '../constants/status'
import Header from '../components/home/Header'
import { normalizeSeverity } from '../api/reports'

// Leaflet default icon fix (needed when react-leaflet is used outside MapView)
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

// ── Severity config ────────────────────────────────────────────────────────────
// All severity levels display as neutral grey per design spec.
const SEV_CONFIG = {
  dangerous: { bg: '#F9FAFB', text: '#4B5563', border: '#E5E7EB', label: 'Dangerous', labelNp: 'खतरनाक' },
  serious:   { bg: '#F9FAFB', text: '#4B5563', border: '#E5E7EB', label: 'Serious',   labelNp: 'गम्भीर'  },
  minor:     { bg: '#F9FAFB', text: '#4B5563', border: '#E5E7EB', label: 'Minor',     labelNp: 'सामान्य' },
  // legacy fallbacks
  high:      { bg: '#F9FAFB', text: '#4B5563', border: '#E5E7EB', label: 'Dangerous', labelNp: 'खतरनाक' },
  medium:    { bg: '#F9FAFB', text: '#4B5563', border: '#E5E7EB', label: 'Serious',   labelNp: 'गम्भीर'  },
  low:       { bg: '#F9FAFB', text: '#4B5563', border: '#E5E7EB', label: 'Minor',     labelNp: 'सामान्य' },
}

// ── Inline translations ────────────────────────────────────────────────────────
const T = {
  en: {
    open: 'Open', inProgress: 'In progress', fixed: 'Fixed',
    location: 'Location', progress: 'Progress', reportDetails: 'Report details',
    share: 'Share', deleteReport: 'Delete this report',
    statusNote: 'Status changes are made by moderators. This is not an official government record.',
    iSeeToo: 'I see this too', youReported: 'You reported this',
    viewDetails: 'View details', openGoogleMaps: 'Open in Google Maps',
    copy: 'Copy', reported: 'Reported', notYet: 'Not yet',
    back: 'Back', reportNumber: 'Report', reportedDate: 'Reported',
    lastUpdate: 'Last update', notAvailable: "This report isn't available",
    goToMap: 'Go to map', goToHome: 'Go to home', loading: 'Loading…', retry: 'Retry',
    before: 'Before', after: 'After', beforeAfter: 'Before & After',
    discussion: 'Comments & Reviews', current: 'Current',
    linkCopied: 'Link copied', coordsCopied: 'Coordinates copied',
    thankYou: 'Thanks for confirming!', alreadyConfirmed: 'Already confirmed',
    upvoteFailed: 'Could not upvote. Try again.',
    deleteConfirm: 'Delete this report?', deleteWarning: 'This will permanently delete the report and all its comments. Cannot be undone.',
    yesDelete: 'Yes, delete', cancel: 'Cancel',
    notAvailableDesc: 'It may have been removed or the link may be incorrect.',
    connectionError: 'Connection error', connectionErrorDesc: 'Could not load this report. Please check your connection.',
    tryAgain: 'Try again', hide: 'Hide', show: 'Show',
    noComments: 'No comments yet', beFirstComment: 'Be the first to comment!',
    comments: 'Comments', reviews: 'Reviews', current_badge: 'Current',
    reviewSelectStar: 'Please select a star rating',
    reviewSubmitted: 'Review submitted!',
    close: 'Close',
  },
  ne: {
    open: 'खुला', inProgress: 'कार्यान्वयन भइरहेको', fixed: 'समाधान',
    location: 'स्थान', progress: 'प्रगति', reportDetails: 'रिपोर्ट विवरण',
    share: 'साझा गर्नुस्', deleteReport: 'रिपोर्ट मेटाउनुस्',
    statusNote: 'स्थिति परिवर्तन मोडेरेटरद्वारा गरिन्छ। यो सरकारी अभिलेख होइन।',
    iSeeToo: 'म पनि देख्छु', youReported: 'तपाईंले रिपोर्ट गर्नुभयो',
    viewDetails: 'विवरण हेर्नुस्', openGoogleMaps: 'गुगल म्यापमा हेर्नुस्',
    copy: 'कपी', reported: 'रिपोर्ट गरिएको', notYet: 'अझै भएको छैन',
    back: 'फर्कनुस्', reportNumber: 'रिपोर्ट', reportedDate: 'रिपोर्ट मिति',
    lastUpdate: 'अन्तिम अद्यावधिक', notAvailable: 'यो रिपोर्ट उपलब्ध छैन',
    goToMap: 'नक्सामा जानुस्', goToHome: 'गृहपृष्ठमा जानुस्', loading: 'लोड हुँदैछ…', retry: 'फेरि प्रयास गर्नुस्',
    before: 'पहिले', after: 'पछि', beforeAfter: 'पहिले र पछि',
    discussion: 'टिप्पणी र समीक्षा', current: 'हालको',
    linkCopied: 'लिङ्क कपी भयो', coordsCopied: 'निर्देशांक कपी भयो',
    thankYou: 'पुष्टि गर्नुभएकोमा धन्यवाद!', alreadyConfirmed: 'पहिलेनै पुष्टि भएको',
    upvoteFailed: 'अपभोट गर्न सकिएन।',
    deleteConfirm: 'रिपोर्ट मेटाउने?', deleteWarning: 'यो रिपोर्ट र सबै टिप्पणी स्थायी रूपमा मेटिनेछ। पूर्ववत् हुँदैन।',
    yesDelete: 'हो, मेटाउनुस्', cancel: 'रद्द गर्नुस्',
    notAvailableDesc: 'यो रिपोर्ट उपलब्ध छैन। लिङ्क गलत हुन सक्छ।',
    connectionError: 'सम्पर्क त्रुटि', connectionErrorDesc: 'रिपोर्ट लोड गर्न सकिएन। आफ्नो इन्टरनेट जाँच गर्नुस्।',
    tryAgain: 'फेरि प्रयास गर्नुस्', hide: 'लुकाउनुस्', show: 'देखाउनुस्',
    noComments: 'अझै टिप्पणी छैन', beFirstComment: 'पहिलो टिप्पणी गर्नुस्!',
    comments: 'टिप्पणी', reviews: 'समीक्षा', current_badge: 'हालको',
    reviewSelectStar: 'कृपया स्टार छान्नुस्',
    reviewSubmitted: 'समीक्षा पठाइयो!',
    close: 'बन्द गर्नुस्',
  },
}

function initials(n = '') {
  const p = n.trim().split(' ')
  return p.length >= 2 ? (p[0][0] + p[p.length-1][0]).toUpperCase() : n.slice(0, 2).toUpperCase()
}

// Fixed avatar style: beige background, dark text — no purple
const AVATAR_BG = '#E4D9CE'  // sadak.brand-tint-2
const AVATAR_FG = '#111111'  // sadak.ink

// ── Toast helper (simple local toast) ─────────────────────────────────────────
function showGlobalToast(msg) {
  // We use the component-level toast state for this — this is a module-level
  // helper that components can call. We handle it via a custom event instead.
  window.dispatchEvent(new CustomEvent('sadak-toast', { detail: { msg } }))
}

// ── Star rating row ────────────────────────────────────────────────────────────
function Stars({ rating, interactive = false, onSelect }) {
  return (
    <div className="flex gap-0.5" role={interactive ? 'radiogroup' : 'img'} aria-label={`Rating: ${rating} out of 5`}>
      {[1,2,3,4,5].map(s => (
        <button
          key={s}
          type="button"
          onClick={() => interactive && onSelect?.(s)}
          aria-label={interactive ? `${s} star${s !== 1 ? 's' : ''}` : undefined}
          className={`leading-none transition-transform ${interactive ? 'hover:scale-125 cursor-pointer' : 'cursor-default'} focus:outline-none`}
        >
          <Star
            size={interactive ? 20 : 14}
            className={s <= rating ? 'text-yellow-400' : 'text-gray-200'}
            fill={s <= rating ? 'currentColor' : 'none'}
          />
        </button>
      ))}
    </div>
  )
}

// ── Loading skeleton ───────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div className="animate-pulse max-w-6xl mx-auto px-4 py-6">
      <div className="h-72 bg-sadak-border rounded-2xl mb-5" />
      <div className="bg-white rounded-2xl border border-sadak-border p-5 mb-4">
        <div className="h-5 bg-sadak-border rounded w-1/3 mb-3" />
        <div className="h-7 bg-sadak-border rounded w-2/3 mb-3" />
        <div className="h-4 bg-sadak-border rounded w-full mb-2" />
        <div className="h-4 bg-sadak-border rounded w-5/6" />
      </div>
    </div>
  )
}

export default function ReportDetail() {
  const { id }     = useParams()
  const navigate   = useNavigate()
  const location   = useLocation()
  const { user }   = useAuth()
  const { settings } = useSettings()
  const lang = settings?.account?.language || 'en'
  const t = T[lang] || T.en

  const [report,        setReport]        = useState(null)
  const [loading,       setLoading]       = useState(true)
  const [error,         setError]         = useState(null) // null | '404' | 'network'
  const [upvoting,      setUpvoting]      = useState(false)
  const [upvoted,       setUpvoted]       = useState(false)
  const [toast,         setToast]         = useState(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)

  // Photo gallery
  const [activePhoto, setActivePhoto]   = useState(0)
  const [modalOpen,   setModalOpen]     = useState(false)

  // Discussion
  const [showComments,      setShowComments]      = useState(false)
  const [activeTab,         setActiveTab]          = useState('comments')
  const [comments,          setComments]           = useState([])
  const [newComment,        setNewComment]         = useState('')
  const [submittingComment, setSubmittingComment]  = useState(false)
  const [reviews,           setReviews]            = useState([])
  const [avgRating,         setAvgRating]          = useState(0)
  const [newRating,         setNewRating]          = useState(0)
  const [newReview,         setNewReview]          = useState('')
  const [submittingReview,  setSubmittingReview]   = useState(false)
  const [hasReviewed,       setHasReviewed]        = useState(false)

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }, [])

  // Listen for global toast events
  useEffect(() => {
    const handler = (e) => showToast(e.detail.msg)
    window.addEventListener('sadak-toast', handler)
    return () => window.removeEventListener('sadak-toast', handler)
  }, [showToast])

  const loadReport = useCallback(() => {
    setLoading(true)
    setError(null)
    getReport(id)
      .then(res => {
        const r = normalizeSeverity(res.data)
        setReport(r)
      })
      .catch(err => {
        if (err.response?.status === 404) {
          setError('404')
        } else {
          setError('network')
        }
      })
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => { loadReport() }, [loadReport])

  // Load comments and reviews once report is known
  useEffect(() => {
    if (!report) return
    getComments(report.id).then(r => setComments(r.data)).catch(() => {})
    getReviews(report.id).then(r => {
      setReviews(r.data.reviews)
      setAvgRating(r.data.average_rating || 0)
      if (user) {
        setHasReviewed(r.data.reviews.some(rv => rv.user?.name === user.name))
      }
    }).catch(() => {})
  }, [report])

  // Escape key to close modal
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') setModalOpen(false) }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1)
    } else {
      navigate('/map')
    }
  }

  const handleShare = async () => {
    const url = window.location.href
    if (navigator.share && window.isSecureContext) {
      try {
        await navigator.share({ title: report?.title, url })
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(url)
        showToast(t.linkCopied)
      } catch {
        showToast('Could not copy link')
      }
    }
  }

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(`${report.latitude}, ${report.longitude}`)
      showToast(t.coordsCopied)
    } catch {
      showToast('Could not copy coordinates')
    }
  }

  const handleUpvote = async () => {
    if (!user) return navigate('/login', { state: { from: location } })
    if (upvoting || upvoted) return
    if (report.reporter_id === user?.id) return
    setUpvoting(true)
    try {
      const res = await upvoteReport(report.id)
      setReport(normalizeSeverity(res.data))
      setUpvoted(true)
      showToast(t.thankYou)
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      if (err.response?.status === 400 && detail.toLowerCase().includes('already')) {
        setUpvoted(true)
        showToast(t.alreadyConfirmed)
      } else {
        showToast(t.upvoteFailed)
      }
    } finally { setUpvoting(false) }
  }

  const handleAddComment = async () => {
    if (!newComment.trim()) return
    setSubmittingComment(true)
    try {
      const res = await addComment(report.id, newComment.trim())
      setComments(prev => [...prev, res.data])
      setNewComment('')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to post comment')
    } finally { setSubmittingComment(false) }
  }

  const handleAddReview = async () => {
    if (newRating === 0) { showToast(t.reviewSelectStar); return }
    setSubmittingReview(true)
    try {
      const res = await addReview(report.id, { rating: newRating, content: newReview.trim() || null })
      setReviews(prev => [res.data, ...prev])
      setHasReviewed(true)
      showToast(t.reviewSubmitted)
      const r = await getReviews(report.id)
      setAvgRating(r.data.average_rating || 0)
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to submit review')
    } finally { setSubmittingReview(false) }
  }

  // ── Loading / error states ──────────────────────────────────────────────────
  if (loading) return <Skeleton />

  if (error === '404') return (
    <div className="min-h-screen bg-sadak-bg flex items-center justify-center px-4" style={{ fontFamily: "'Inter',system-ui,sans-serif" }}>
      <div className="text-center max-w-sm">
        <div className="w-16 h-16 bg-sadak-brand-tint rounded-2xl flex items-center justify-center mx-auto mb-4">
          <MapPin size={28} className="text-sadak-brand" />
        </div>
        <h1 className="text-xl font-bold text-sadak-ink mb-2">{t.notAvailable}</h1>
        <p className="text-sadak-muted text-sm mb-6">{t.notAvailableDesc}</p>
        <div className="flex gap-3 justify-center">
          <Link to="/map"
            className="bg-sadak-brand text-white font-semibold px-5 py-3 rounded-xl text-sm hover:bg-sadak-brand-dark transition-colors min-h-[44px] flex items-center">
            {t.goToMap}
          </Link>
          <Link to="/"
            className="border border-sadak-border text-sadak-ink font-semibold px-5 py-3 rounded-xl text-sm hover:bg-sadak-brand-tint transition-colors min-h-[44px] flex items-center">
            {t.goToHome}
          </Link>
        </div>
      </div>
    </div>
  )

  if (error === 'network') return (
    <div className="min-h-screen bg-sadak-bg flex items-center justify-center px-4" style={{ fontFamily: "'Inter',system-ui,sans-serif" }}>
      <div className="text-center max-w-sm">
        <div className="w-16 h-16 bg-sadak-brand-tint rounded-2xl flex items-center justify-center mx-auto mb-4">
          <X size={28} className="text-sadak-brand" />
        </div>
        <h1 className="text-xl font-bold text-sadak-ink mb-2">{t.connectionError}</h1>
        <p className="text-sadak-muted text-sm mb-6">{t.connectionErrorDesc}</p>
        <button onClick={loadReport}
          className="bg-sadak-brand text-white font-semibold px-5 py-3 rounded-xl text-sm hover:bg-sadak-brand-dark transition-colors min-h-[44px]">
          {t.tryAgain}
        </button>
      </div>
    </div>
  )

  if (!report) return null

  // ── Derived display data ──────────────────────────────────────────────────
  const sev = SEV_CONFIG[report.severity] || SEV_CONFIG.minor
  const badge = STATUS_BADGE[report.status] || STATUS_BADGE.pending

  const catObj = report.category ? getCategory(report.category) : null
  const subObj = report.category && report.subcategory ? getSubtype(report.category, report.subcategory) : null
  const catLabel = catObj ? catObj.labelEn : (report.damage_type ? report.damage_type.replace(/_/g, ' ') : '')
  const subLabel = subObj ? subObj.labelEn : ''
  const catLabelNp = catObj ? catObj.labelNp : ''
  const subLabelNp = subObj ? subObj.labelNp : ''

  // Build photos array: photo_url, extra_photo_urls (JSON), after_photo_url
  const extraPhotos = (() => {
    try { return report.extra_photo_urls ? JSON.parse(report.extra_photo_urls) : [] }
    catch { return [] }
  })()
  const photos = [report.photo_url, ...extraPhotos].filter(Boolean).slice(0, 3)
  const afterPhoto = report.after_photo_url || null

  // Can current user delete?
  const canDelete = user && (user.is_admin || (report.reporter_id === user.id && report.status !== 'fixed'))

  return (
    <div className="min-h-screen bg-sadak-bg" style={{ fontFamily: "'Inter',system-ui,sans-serif" }}>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[9999] bg-sadak-ink text-white px-4 py-3 rounded-2xl shadow-2xl text-sm font-medium"
          style={{ animation: 'slideUp .3s ease-out' }}>
          {toast}
        </div>
      )}

      <style>{`
        @keyframes slideUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
        .comment-item{animation:fadeIn .25s ease-out}
        .leaflet-container{z-index:1}
      `}</style>

      {/* ── Desktop header (md+) ── */}
      <div className="hidden md:block">
        <Header activeNav="" />
      </div>

      {/* ── Phone top bar (< md) ── */}
      <div className="md:hidden flex items-center gap-3 px-4 h-12 border-b border-sadak-border bg-white sticky top-0 z-30">
        <button
          onClick={handleBack}
          aria-label={t.back}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-sadak-muted hover:text-sadak-ink transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 rounded-lg"
        >
          <ArrowLeft size={18} />
        </button>
        <span className="flex-1 text-sm font-semibold truncate text-sadak-ink">
          {t.reportNumber} #{report.id}
        </span>
        <button
          onClick={handleShare}
          aria-label={t.share}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-sadak-muted hover:text-sadak-ink transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 rounded-lg"
        >
          <Share2 size={18} />
        </button>
      </div>

      {/* ── Photo modal ── */}
      {modalOpen && photos.length > 0 && (
        <div
          className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
          onClick={() => setModalOpen(false)}
        >
          <button
            onClick={() => setModalOpen(false)}
            aria-label={t.close}
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/80 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/40 rounded-lg"
          >
            <X size={22} />
          </button>
          {activePhoto > 0 && (
            <button
              onClick={e => { e.stopPropagation(); setActivePhoto(p => p - 1) }}
              aria-label="Previous photo"
              className="absolute left-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/80 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/40 rounded-lg"
            >
              <ArrowLeft size={22} />
            </button>
          )}
          {activePhoto < photos.length - 1 && (
            <button
              onClick={e => { e.stopPropagation(); setActivePhoto(p => p + 1) }}
              aria-label="Next photo"
              className="absolute right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/80 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/40 rounded-lg"
            >
              <ArrowRight size={22} />
            </button>
          )}
          <img
            src={getPhotoUrl(photos[activePhoto])}
            alt={`Photo ${activePhoto + 1} of ${photos.length}`}
            className="max-w-full max-h-full object-contain px-16"
            onClick={e => e.stopPropagation()}
          />
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/60 text-sm">
            {activePhoto + 1} / {photos.length}
          </span>
        </div>
      )}

      {/* ── Main layout ── */}
      {/* Phone: extra bottom padding so sticky bar doesn't overlap last card */}
      <div
        className="max-w-6xl mx-auto px-4 py-6 md:flex md:gap-6 md:items-start md:pb-6"
        style={{ paddingBottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}
      >

        {/* ── Left column ── */}
        {/* On phone: flex-col with explicit order so location slots between progress and discussion */}
        <div className="flex-1 md:max-w-[700px] flex flex-col md:block gap-4 md:space-y-4">{/* phone: flex-col; desktop: block space-y-4 */}

          {/* Photo gallery — phone order 1 */}
          {(photos.length > 0 || afterPhoto) && (
            <div className="order-1 md:order-none">
              {/* Main photo */}
              {photos.length > 0 && (
                <div className="relative rounded-2xl overflow-hidden bg-sadak-border mb-2">
                  <img
                    src={getPhotoUrl(photos[activePhoto])}
                    alt={`Report photo ${activePhoto + 1}`}
                    loading="lazy"
                    className="w-full h-72 md:h-96 object-cover cursor-pointer"
                    onClick={() => setModalOpen(true)}
                  />
                  {/* Counter badge */}
                  {photos.length > 1 && (
                    <span className="absolute bottom-3 right-3 bg-black/60 text-white text-xs font-semibold px-2.5 py-1 rounded-full">
                      {activePhoto + 1} / {photos.length}
                    </span>
                  )}
                </div>
              )}
              {/* Thumbnails */}
              {(photos.length > 1 || afterPhoto) && (
                <div className="flex gap-2 overflow-x-auto">
                  {photos.map((url, i) => (
                    <button
                      key={i}
                      onClick={() => setActivePhoto(i)}
                      aria-label={`Photo ${i + 1}`}
                      className={`shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 transition-all ${activePhoto === i ? 'border-sadak-brand' : 'border-transparent'} focus:outline-none focus:ring-2 focus:ring-sadak-brand/40`}
                    >
                      <img
                        src={getPhotoUrl(url)}
                        alt={`Thumbnail ${i + 1}`}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Before / After — shown only on fixed reports when after_photo_url is set */}
          {afterPhoto && report.status === 'fixed' && (
            <div className="order-2 md:order-none bg-white rounded-2xl border border-sadak-border shadow-sm p-4">
              <h2 className="text-sm font-bold text-sadak-ink mb-3">{t.beforeAfter}</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-semibold text-sadak-muted mb-1.5">{t.before}</p>
                  <div className="rounded-xl overflow-hidden bg-sadak-border">
                    <img
                      src={getPhotoUrl(photos[0])}
                      alt="Before repair"
                      loading="lazy"
                      className="w-full h-36 object-cover"
                    />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-green-700 mb-1.5">{t.after}</p>
                  <div className="rounded-xl overflow-hidden bg-sadak-border">
                    <img
                      src={getPhotoUrl(afterPhoto)}
                      alt="After repair"
                      loading="lazy"
                      className="w-full h-36 object-cover"
                    />
                  </div>
                </div>
              </div>
              {/* TODO: "Is it really fixed?" voting — not built yet */}
            </div>
          )}

          {/* Main card — phone order 2 */}
          <div className="order-2 md:order-none bg-white rounded-2xl border border-sadak-border shadow-sm overflow-hidden">
            {/* Fix 4: dark severity bar removed */}
            <div className="p-5">

              {/* Badge row */}
              <div className="flex items-center gap-2 flex-wrap mb-3">
                {/* Status badge — single language */}
                <span
                  className="text-xs font-semibold px-2.5 py-1 rounded-full border"
                  style={{ background: badge.bg, color: badge.text, borderColor: badge.border }}
                >
                  <span className="w-1.5 h-1.5 rounded-full inline-block mr-1.5" style={{ background: badge.dot }} />
                  {lang === 'ne' ? badge.ne : badge.en}
                </span>

                {/* Category chip — single language */}
                {catLabel && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sadak-brand-tint text-sadak-brand border border-sadak-brand-tint-2">
                    {lang === 'ne'
                      ? `${catLabelNp || catLabel}${subLabelNp ? ` · ${subLabelNp}` : (subLabel ? ` · ${subLabel}` : '')}`
                      : `${catLabel}${subLabel ? ` · ${subLabel}` : ''}`}
                  </span>
                )}

                {/* Severity chip — single language */}
                <span
                  className="text-xs font-semibold px-2.5 py-1 rounded-full border"
                  style={{ background: sev.bg, color: sev.text, borderColor: sev.border }}
                >
                  {lang === 'ne' ? sev.labelNp : sev.label}
                </span>
              </div>

              {/* Title */}
              <h1 className="text-lg font-bold text-sadak-ink leading-tight mb-4">
                {report.title}
              </h1>

              <div className="border-t border-sadak-border mb-4" />

              {/* Meta fields */}
              <div className="space-y-2.5">
                {/* Area */}
                {(report.area_name || report.address) && (
                  <div className="flex items-start gap-2.5 text-sm text-sadak-muted">
                    <span className="w-7 h-7 bg-sadak-brand-tint rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin size={14} className="text-sadak-brand" />
                    </span>
                    <div>
                      {report.area_name && (
                        <p className="text-sadak-ink font-medium">
                          {lang === 'ne'
                            ? (report.area_name_ne || report.area_name)
                            : report.area_name}
                        </p>
                      )}
                      {!report.area_name && report.address && <p className="text-sadak-ink font-medium">{report.address}</p>}
                    </div>
                  </div>
                )}

                {/* Time */}
                <div className="flex items-center gap-2.5 text-sm text-sadak-muted">
                  <span className="w-7 h-7 bg-sadak-brand-tint rounded-lg flex items-center justify-center shrink-0">
                    <Clock size={14} className="text-sadak-brand" />
                  </span>
                  <span>{timeAgo(report.created_at)} · {formatDateTime(report.created_at)}</span>
                </div>

                {/* Reporter — beige avatar, no purple (Fix 3) */}
                <div className="flex items-center gap-2.5 text-sm text-sadak-muted">
                  <span className="w-7 h-7 bg-sadak-bg rounded-lg flex items-center justify-center shrink-0">
                    <User size={14} className="text-sadak-muted" />
                  </span>
                  <div className="flex items-center gap-2">
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold"
                      style={{ background: AVATAR_BG, color: AVATAR_FG }}
                    >
                      {initials(report.reporter?.name || '?')}
                    </div>
                    <span>{report.reporter?.name || 'A citizen'}</span>
                  </div>
                </div>

                {/* Upvotes */}
                <div className="flex items-center gap-2.5 text-sm text-sadak-muted">
                  <span className="w-7 h-7 bg-sadak-brand-tint rounded-lg flex items-center justify-center shrink-0">
                    <ThumbsUp size={14} className="text-sadak-brand" />
                  </span>
                  <span>
                    <strong className="text-sadak-ink">{report.upvotes}</strong> citizens confirmed this problem
                  </span>
                </div>
              </div>

              {/* Description */}
              {report.description && (
                <>
                  <div className="border-t border-sadak-border mt-4 mb-3" />
                  <p className="text-sm text-sadak-muted leading-relaxed">{report.description}</p>
                </>
              )}

              {/* TODO: show "Category suggested by AI and confirmed by the reporter"
                  when API exposes ai_category_confirmed field */}
            </div>
          </div>



          {/* Progress timeline — phone order 3 */}
          <div className="order-3 md:order-none bg-white rounded-2xl border border-sadak-border shadow-sm p-5">
            <h2 className="text-sm font-bold text-sadak-ink mb-4">
              {t.progress}
            </h2>
            <div className="space-y-4">
              {/* Step 1: Reported — always completed; dark ink circle (Fix 2) */}
              <div className="flex items-start gap-3">
                <span className="shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: '#111111' }}>
                  <svg width="10" height="8" viewBox="0 0 10 8" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-sadak-ink">
                      {t.reported}
                    </p>
                    {report.status === 'pending' && (
                      <span className="text-xs bg-sadak-brand-tint text-sadak-brand border border-sadak-brand px-2 py-0.5 rounded-full font-semibold">
                        {t.current_badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-sadak-muted mt-0.5">{formatDate(report.created_at)}</p>
                </div>
              </div>

              {/* Step 2: In progress — dark ink when reached (Fix 2), not green */}
              <div className="flex items-start gap-3">
                {(report.status === 'in_progress' || report.status === 'fixed') ? (
                  <span className="shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: '#111111' }}>
                    <svg width="10" height="8" viewBox="0 0 10 8" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </span>
                ) : (
                  <Circle size={20} className="text-sadak-muted shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={`text-sm font-semibold ${(report.status === 'in_progress' || report.status === 'fixed') ? 'text-sadak-ink' : 'text-sadak-muted'}`}>
                      {t.inProgress}
                    </p>
                    {report.status === 'in_progress' && (
                      <span className="text-xs bg-sadak-brand-tint text-sadak-brand border border-sadak-brand px-2 py-0.5 rounded-full font-semibold">
                        {t.current_badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-sadak-muted mt-0.5">
                    {(report.status === 'in_progress' || report.status === 'fixed')
                      ? `${formatDate(report.updated_at)} (approx)`
                      : t.notYet}
                  </p>
                </div>
              </div>

              {/* Step 3: Fixed — green circle only when actually fixed (Fix 2) */}
              <div className="flex items-start gap-3">
                {report.status === 'fixed' ? (
                  <CheckCircle size={20} className="text-sadak-status-fixed shrink-0 mt-0.5" />
                ) : (
                  <Circle size={20} className="text-sadak-muted shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={`text-sm font-semibold ${report.status === 'fixed' ? 'text-sadak-ink' : 'text-sadak-muted'}`}>
                      {t.fixed}
                    </p>
                    {report.status === 'fixed' && (
                      <span className="text-xs bg-sadak-brand-tint text-sadak-brand border border-sadak-brand px-2 py-0.5 rounded-full font-semibold">
                        {t.current_badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-sadak-muted mt-0.5">
                    {report.fixed_at ? formatDate(report.fixed_at) : t.notYet}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-sadak-muted mt-4 pt-3 border-t border-sadak-border leading-relaxed">
              {t.statusNote}
            </p>
          </div>

          {/* Discussion — phone order 5 */}
          <button
            onClick={() => setShowComments(s => !s)}
            className="order-5 md:order-none w-full bg-white rounded-2xl border border-sadak-border shadow-sm px-5 py-4 flex items-center justify-between hover:bg-sadak-bg active:scale-[0.99] transition-all focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
            aria-expanded={showComments}
          >
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 bg-sadak-brand-tint rounded-xl flex items-center justify-center shrink-0">
                <MessageSquare size={16} className="text-sadak-brand" />
              </span>
              <div className="text-left">
                <p className="text-sm font-semibold text-sadak-ink">{t.discussion}</p>
                <p className="text-xs text-sadak-muted mt-0.5">
                  {comments.length} {t.comments.toLowerCase()}
                  {' · '}{reviews.length} {t.reviews.toLowerCase()}
                  {avgRating > 0 ? ` · ★ ${avgRating.toFixed(1)}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-sadak-brand font-semibold">{showComments ? t.hide : t.show}</span>
              <ChevronDown size={16} className={`text-sadak-muted transition-transform duration-200 ${showComments ? 'rotate-180' : ''}`} />
            </div>
          </button>

          {showComments && (
            <div className="order-5 md:order-none bg-white rounded-2xl border border-sadak-border shadow-sm overflow-hidden">
              {/* Tab bar */}
              <div className="flex border-b border-sadak-border">
                <button
                  onClick={() => setActiveTab('comments')}
                  className={`flex-1 flex items-center justify-center gap-2 py-3.5 text-sm font-semibold transition-colors focus:outline-none
                    ${activeTab === 'comments'
                      ? 'text-sadak-brand border-b-2 border-sadak-brand bg-sadak-brand-tint/40'
                      : 'text-sadak-muted hover:text-sadak-ink hover:bg-sadak-bg'}`}
                >
                  <MessageSquare size={14} />
                  {t.comments}
                  <span className={`text-xs px-2 py-0.5 rounded-full font-bold
                    ${activeTab === 'comments' ? 'bg-sadak-brand-tint text-sadak-brand' : 'bg-sadak-bg text-sadak-muted'}`}>
                    {comments.length}
                  </span>
                </button>
                {/* Reviews tab: only show on fixed reports */}
                {report.status === 'fixed' && (
                  <button
                    onClick={() => setActiveTab('reviews')}
                    className={`flex-1 flex items-center justify-center gap-2 py-3.5 text-sm font-semibold transition-colors focus:outline-none
                      ${activeTab === 'reviews'
                        ? 'text-sadak-brand border-b-2 border-sadak-brand bg-sadak-brand-tint/40'
                        : 'text-sadak-muted hover:text-sadak-ink hover:bg-sadak-bg'}`}
                  >
                    <Star size={14} />
                    {t.reviews}
                    <span className={`text-xs px-2 py-0.5 rounded-full font-bold
                      ${activeTab === 'reviews' ? 'bg-sadak-brand-tint text-sadak-brand' : 'bg-sadak-bg text-sadak-muted'}`}>
                      {reviews.length}
                    </span>
                  </button>
                )}
              </div>

              {/* Comments tab */}
              {activeTab === 'comments' && (
                <div>
                  {user ? (
                    <div className="p-4 border-b border-sadak-border bg-sadak-bg/50">
                      <div className="flex gap-3">
                        {/* Current user avatar — beige, no purple (Fix 3) */}
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                          style={{ background: AVATAR_BG, color: AVATAR_FG }}
                        >
                          {initials(user.name || '')}
                        </div>
                        <div className="flex-1">
                          <textarea
                            value={newComment}
                            onChange={e => setNewComment(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAddComment() }}
                            placeholder="Add a comment…"
                            maxLength={500}
                            rows={2}
                            className="w-full border border-sadak-border rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand bg-white transition-all"
                          />
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-xs text-sadak-muted">{newComment.length}/500</span>
                            <button
                              onClick={handleAddComment}
                              disabled={!newComment.trim() || submittingComment}
                              className="bg-sadak-brand hover:bg-sadak-brand-dark text-white text-xs font-bold px-4 py-1.5 rounded-full disabled:opacity-50 transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
                            >
                              {submittingComment ? t.loading : 'Post'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 border-b border-sadak-border text-center">
                      <p className="text-sm text-sadak-muted">
                        <button onClick={() => navigate('/login')} className="text-sadak-brand font-semibold hover:underline">Login</button>
                        {' '}to join the conversation
                      </p>
                    </div>
                  )}

                  <div className="divide-y divide-sadak-border">
                    {comments.length === 0 ? (
                      <div className="py-10 text-center">
                        <MessageSquare size={28} className="text-sadak-muted mx-auto mb-2 opacity-40" />
                        <p className="text-sm text-sadak-muted font-medium">{t.noComments}</p>
                        <p className="text-xs text-sadak-muted mt-1">{t.beFirstComment}</p>
                      </div>
                    ) : comments.map(c => (
                      <div key={c.id} className="comment-item px-4 py-3 hover:bg-sadak-bg transition-colors">
                        <div className="flex items-start gap-3">
                          {/* Comment author avatar — beige, no purple (Fix 3) */}
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                            style={{ background: AVATAR_BG, color: AVATAR_FG }}
                          >
                            {c.user?.avatar_initials || initials(c.user?.name || '?')}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <p className="text-xs font-bold text-sadak-ink">{c.user?.name}</p>
                              <div className="flex items-center gap-2 shrink-0">
                                <p className="text-xs text-sadak-muted">{c.time_ago}</p>
                                {c.is_mine && (
                                  <button
                                    onClick={async () => {
                                      if (!window.confirm('Delete this comment?')) return
                                      try {
                                        await deleteComment(c.id)
                                        setComments(prev => prev.filter(x => x.id !== c.id))
                                      } catch {}
                                    }}
                                    aria-label="Delete comment"
                                    className="text-sadak-muted hover:text-sadak-status-open transition-colors p-1 focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 rounded"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                                {/* TODO: comment flag — no moderation backend yet */}
                              </div>
                            </div>
                            <p className="text-sm text-sadak-muted leading-relaxed">{c.content}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Reviews tab */}
              {activeTab === 'reviews' && report.status === 'fixed' && (
                <div>
                  {reviews.length > 0 && (
                    <div className="p-4 border-b border-sadak-border bg-yellow-50/40 flex items-center gap-5">
                      <div className="text-center shrink-0">
                        <p className="text-4xl font-extrabold text-sadak-ink leading-none">{avgRating.toFixed(1)}</p>
                        <Stars rating={Math.round(avgRating)} />
                        <p className="text-xs text-sadak-muted mt-1">{reviews.length} {t.reviews.toLowerCase()}</p>
                      </div>
                      <div className="flex-1 space-y-1">
                        {[5,4,3,2,1].map(star => {
                          const count = reviews.filter(r => r.rating === star).length
                          const pct   = reviews.length ? Math.round((count / reviews.length) * 100) : 0
                          return (
                            <div key={star} className="flex items-center gap-2">
                              <span className="text-xs text-sadak-muted w-3 shrink-0">{star}</span>
                              <div className="flex-1 h-1.5 bg-sadak-border rounded-full overflow-hidden">
                                <div className="h-full bg-yellow-400 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs text-sadak-muted w-5 text-right">{count}</span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {user && !hasReviewed && (
                    <div className="p-4 border-b border-sadak-border bg-sadak-bg/50">
                      <p className="text-xs font-bold text-sadak-ink uppercase tracking-wide mb-3">Rate this repair</p>
                      <div className="flex items-center gap-3 mb-3">
                        <Stars rating={newRating} interactive onSelect={setNewRating} />
                        {newRating > 0 && (
                          <span className="text-xs text-sadak-muted font-medium">
                            {['', 'Very bad', 'Bad', 'Okay', 'Good', 'Excellent!'][newRating]}
                          </span>
                        )}
                      </div>
                      <textarea
                        value={newReview}
                        onChange={e => setNewReview(e.target.value)}
                        placeholder="How was the repair quality? (optional)"
                        maxLength={300}
                        rows={2}
                        className="w-full border border-sadak-border rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand bg-white transition-all"
                      />
                      <button
                        onClick={handleAddReview}
                        disabled={newRating === 0 || submittingReview}
                        className="mt-2 w-full bg-sadak-brand hover:bg-sadak-brand-dark text-white font-bold py-2.5 rounded-xl text-sm disabled:opacity-50 transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
                      >
                        {submittingReview ? t.loading : 'Submit Review'}
                      </button>
                    </div>
                  )}

                  {user && hasReviewed && (
                    <div className="p-4 border-b border-sadak-border flex items-center gap-2 text-sm text-green-700 bg-green-50/60">
                      <CheckCircle size={16} /> You've already reviewed this repair.
                    </div>
                  )}

                  {!user && (
                    <div className="p-4 border-b border-sadak-border text-center">
                      <p className="text-sm text-sadak-muted">
                        <button onClick={() => navigate('/login')} className="text-sadak-brand font-semibold hover:underline">Login</button>
                        {' '}to leave a review
                      </p>
                    </div>
                  )}

                  <div className="divide-y divide-sadak-border">
                    {reviews.length === 0 ? (
                      <div className="py-10 text-center">
                        <Star size={28} className="text-sadak-muted mx-auto mb-2 opacity-40" />
                        <p className="text-sm text-sadak-muted font-medium">No reviews yet</p>
                        <p className="text-xs text-sadak-muted mt-1">Be the first to review this repair!</p>
                      </div>
                    ) : reviews.map(r => (
                      <div key={r.id} className="comment-item flex items-start gap-3 px-4 py-3.5 hover:bg-sadak-bg/60 transition-colors">
                        {/* Review author avatar — beige, no purple (Fix 3) */}
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                          style={{ background: AVATAR_BG, color: AVATAR_FG }}
                        >
                          {r.user?.avatar_initials || initials(r.user?.name || '?')}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-sadak-ink">{r.user?.name}</p>
                            <p className="text-xs text-sadak-muted shrink-0">{r.time_ago}</p>
                          </div>
                          <div className="my-0.5"><Stars rating={r.rating} /></div>
                          {r.content && <p className="text-sm text-sadak-muted leading-relaxed mt-0.5">{r.content}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TODO: post report — no moderation backend yet */}

          {/* ── Phone inline cards (< md) — Fix 5: location/report-details/delete slotted between progress and discussion ── */}
          {/* location: order-4, report-details: order-6, delete: order-7 */}
          {/* On desktop (md:hidden) these are hidden and provided in the right sticky column */}

          {/* Location card — phone only, order 4 */}
          <div className="md:hidden order-4 bg-white rounded-2xl border border-sadak-border shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-sadak-border">
              <h2 className="text-sm font-bold text-sadak-ink flex items-center gap-2">
                <MapPin size={15} className="text-sadak-brand" />
                {t.location}
              </h2>
            </div>
            <div style={{ height: 160 }}>
              <MapContainer
                center={[report.latitude, report.longitude]}
                zoom={16}
                style={{ height: '100%', width: '100%' }}
                dragging={false}
                zoomControl={false}
                scrollWheelZoom={false}
                attributionControl={false}
              >
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Marker
                  position={[report.latitude, report.longitude]}
                  icon={makeMapPin(report)}
                />
              </MapContainer>
            </div>
            <div className="px-4 py-3 space-y-2">
              {report.area_name && (
                <div>
                  <p className="text-sm text-sadak-ink font-medium">
                    {lang === 'ne'
                      ? (report.area_name_ne || report.area_name)
                      : report.area_name}
                  </p>
                </div>
              )}
              <div className="flex gap-2">
                <a
                  href={`https://www.google.com/maps?q=${report.latitude},${report.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold text-sadak-brand border border-sadak-brand-tint-2 bg-sadak-brand-tint hover:bg-sadak-brand hover:text-white px-3 py-2 rounded-xl transition-all min-h-[44px]"
                >
                  <ExternalLink size={12} />
                  {t.openGoogleMaps}
                </a>
                <button
                  onClick={handleCopyCoords}
                  className="flex items-center justify-center gap-1.5 text-xs font-semibold text-sadak-muted border border-sadak-border hover:border-sadak-brand hover:text-sadak-brand px-3 py-2 rounded-xl transition-all min-h-[44px]"
                >
                  <Copy size={12} />
                  {t.copy}
                </button>
              </div>
            </div>
          </div>

          {/* Report details card — phone only, order 6 */}
          <div className="md:hidden order-6 bg-white rounded-2xl border border-sadak-border shadow-sm p-4">
            <h2 className="text-sm font-bold text-sadak-ink mb-3">{t.reportDetails}</h2>
            <div className="space-y-2 text-xs text-sadak-muted">
              <div className="flex justify-between">
                <span>{t.reportNumber}</span>
                <span className="font-semibold text-sadak-ink">#{report.id}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.reportedDate}</span>
                <span className="font-semibold text-sadak-ink">{formatDate(report.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.lastUpdate}</span>
                <span className="font-semibold text-sadak-ink">{formatDate(report.updated_at || report.created_at)}</span>
              </div>
            </div>
          </div>

          {/* Delete — phone only, order 7 */}
          {canDelete && (
            <div className="md:hidden order-7 bg-white rounded-2xl border border-sadak-border shadow-sm p-4">
              {!deleteConfirm ? (
                <button
                  onClick={() => setDeleteConfirm(true)}
                  className="flex items-center gap-2 text-sm text-sadak-status-open hover:text-sadak-sev-dangerous font-medium focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px] rounded-lg px-1"
                >
                  <Trash2 size={15} />
                  {t.deleteReport}
                </button>
              ) : (
                <div className="bg-red-50 border border-red-100 rounded-2xl p-4">
                  <p className="text-sm font-bold text-red-800 mb-1">{t.deleteConfirm}</p>
                  <p className="text-xs text-red-600 mb-4 leading-relaxed">{t.deleteWarning}</p>
                  <div className="flex gap-3">
                    <button
                      onClick={async () => {
                        try {
                          await api.delete(`/reports/${report.id}`)
                          showToast('Report deleted!')
                          setTimeout(() => navigate('/map'), 1000)
                        } catch (err) {
                          setDeleteConfirm(false)
                          showToast(err.response?.data?.detail || 'Delete failed')
                        }
                      }}
                      className="flex-1 bg-sadak-status-open text-white font-bold py-2.5 rounded-xl text-sm"
                    >
                      {t.yesDelete}
                    </button>
                    <button
                      onClick={() => setDeleteConfirm(false)}
                      className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-2.5 rounded-xl text-sm"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>

        {/* ── Right column (desktop sticky) ── */}
        <div className="hidden md:block w-[340px] shrink-0 sticky top-[57px] space-y-4">

          {/* Location card */}
          <div className="bg-white rounded-2xl border border-sadak-border shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-sadak-border flex items-center justify-between">
              <h2 className="text-sm font-bold text-sadak-ink flex items-center gap-2">
                <MapPin size={15} className="text-sadak-brand" />
                {t.location}
              </h2>
            </div>
            {/* Mini map */}
            <div style={{ height: 200 }}>
              <MapContainer
                center={[report.latitude, report.longitude]}
                zoom={16}
                style={{ height: '100%', width: '100%' }}
                dragging={false}
                zoomControl={false}
                scrollWheelZoom={false}
                attributionControl={false}
              >
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Marker
                  position={[report.latitude, report.longitude]}
                  icon={makeMapPin(report)}
                />
              </MapContainer>
            </div>
            <div className="px-4 py-3 space-y-2">
              {report.area_name && (
                <div className="flex items-start gap-2">
                  <MapPin size={13} className="text-sadak-muted mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm text-sadak-ink font-medium">
                      {lang === 'ne'
                        ? (report.area_name_ne || report.area_name)
                        : report.area_name}
                    </p>
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <a
                  href={`https://www.google.com/maps?q=${report.latitude},${report.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold text-sadak-brand border border-sadak-brand-tint-2 bg-sadak-brand-tint hover:bg-sadak-brand hover:text-white px-3 py-2 rounded-xl transition-all min-h-[44px] focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
                >
                  <ExternalLink size={12} />
                  {t.openGoogleMaps}
                </a>
                <button
                  onClick={handleCopyCoords}
                  aria-label={t.copy}
                  className="flex items-center justify-center gap-1.5 text-xs font-semibold text-sadak-muted border border-sadak-border hover:border-sadak-brand hover:text-sadak-brand px-3 py-2 rounded-xl transition-all min-h-[44px] focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
                >
                  <Copy size={12} />
                  {t.copy}
                </button>
              </div>
            </div>
          </div>

          {/* Report details card */}
          <div className="bg-white rounded-2xl border border-sadak-border shadow-sm p-4">
            <h2 className="text-sm font-bold text-sadak-ink mb-3">{t.reportDetails}</h2>
            <div className="space-y-2 text-xs text-sadak-muted">
              <div className="flex justify-between">
                <span>{t.reportNumber}</span>
                <span className="font-semibold text-sadak-ink">#{report.id}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.reportedDate}</span>
                <span className="font-semibold text-sadak-ink">{formatDate(report.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.lastUpdate}</span>
                <span className="font-semibold text-sadak-ink">{formatDate(report.updated_at || report.created_at)}</span>
              </div>
            </div>
          </div>

          {/* Desktop actions (right column) */}
          <div className="bg-white rounded-2xl border border-sadak-border shadow-sm p-4 space-y-3">
            {report.reporter_id === user?.id ? (
              <p className="text-sadak-muted text-sm py-1">{t.youReported}</p>
            ) : (
              <button
                onClick={handleUpvote}
                disabled={upvoting || upvoted}
                className={`w-full flex items-center justify-center gap-2 font-bold px-5 py-3 rounded-2xl min-h-[44px] transition-all focus:outline-none focus:ring-2 focus:ring-sadak-brand/40
                  ${upvoted
                    ? 'bg-sadak-brand-tint text-sadak-brand border-2 border-sadak-brand'
                    : 'bg-sadak-brand hover:bg-sadak-brand-dark text-white shadow-md active:scale-95'
                  } disabled:opacity-60`}
              >
                {upvoting
                  ? <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                  : <ThumbsUp size={16} />}
                {t.iSeeToo} · {report.upvotes}
              </button>
            )}

            <button
              onClick={handleShare}
              className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-sadak-muted border border-sadak-border hover:border-sadak-brand hover:text-sadak-brand px-4 py-3 rounded-2xl min-h-[44px] transition-all focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
            >
              <Share2 size={16} />
              {t.share}
            </button>

            {/* TODO: Follow button — no /reports/:id/follow endpoint yet */}
          </div>

          {/* Delete (desktop) */}
          {canDelete && (
            <div className="bg-white rounded-2xl border border-sadak-border shadow-sm p-4">
              {!deleteConfirm ? (
                <button
                  onClick={() => setDeleteConfirm(true)}
                  className="flex items-center gap-2 text-sm text-sadak-status-open hover:text-sadak-sev-dangerous font-medium focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px] rounded-lg px-1"
                >
                  <Trash2 size={15} />
                  {t.deleteReport}
                </button>
              ) : (
                <div>
                  <p className="text-sm font-bold text-red-800 mb-1">{t.deleteConfirm}</p>
                  <p className="text-xs text-red-600 mb-4 leading-relaxed">{t.deleteWarning}</p>
                  <div className="flex gap-3">
                    <button
                      onClick={async () => {
                        try {
                          await api.delete(`/reports/${report.id}`)
                          showToast('Report deleted!')
                          setTimeout(() => navigate('/map'), 1000)
                        } catch (err) {
                          setDeleteConfirm(false)
                          showToast(err.response?.data?.detail || 'Delete failed')
                        }
                      }}
                      className="flex-1 bg-sadak-status-open hover:bg-sadak-sev-dangerous text-white font-bold py-2.5 rounded-xl text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
                    >
                      {t.yesDelete}
                    </button>
                    <button
                      onClick={() => setDeleteConfirm(false)}
                      className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-2.5 rounded-xl text-sm hover:bg-sadak-bg transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-border"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

      </div>

      {/* ── Phone sticky bottom action bar — Fix 6 ── */}
      {/* Fixed at bottom viewport, respects safe area inset */}
      <div
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-sadak-border px-4 flex gap-3"
        style={{ paddingTop: '0.75rem', paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {report.reporter_id === user?.id ? (
          <p className="flex-1 text-center text-sadak-muted text-sm py-2">{t.youReported}</p>
        ) : (
          <button
            onClick={handleUpvote}
            disabled={upvoting || upvoted}
            className={`flex-1 flex items-center justify-center gap-2 font-bold px-5 py-3 rounded-2xl min-h-[44px] transition-all focus:outline-none focus:ring-2 focus:ring-sadak-brand/40
              ${upvoted
                ? 'bg-sadak-brand-tint text-sadak-brand border-2 border-sadak-brand'
                : 'bg-sadak-brand hover:bg-sadak-brand-dark text-white shadow-md active:scale-95'
              } disabled:opacity-60`}
          >
            {upvoting
              ? <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              : <ThumbsUp size={16} />}
            {t.iSeeToo} · {report.upvotes}
          </button>
        )}
        <button
          onClick={handleShare}
          aria-label={t.share}
          className="flex items-center justify-center min-w-[44px] min-h-[44px] border border-sadak-border rounded-2xl text-sadak-muted hover:border-sadak-brand hover:text-sadak-brand transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 px-3"
        >
          <Share2 size={18} />
        </button>
      </div>

    </div>
  )
}
