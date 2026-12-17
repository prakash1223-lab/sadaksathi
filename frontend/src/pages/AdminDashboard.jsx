import { useEffect, useState, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.heat'
import {
  AlertTriangle, CheckCircle2, Clock, FileText, Eye, EyeOff,
  Download, ChevronLeft, ChevronRight, RefreshCw, MapPin,
  Users, TrendingUp, Flame, Flag, MessageSquare, Trash2
} from 'lucide-react'
import { timeAgo } from '../utils/time'
import { useAuth } from '../context/AuthContext'
import {
  getAdminStats, getAdminReports, updateStatus, exportCsv, getHeatmapData,
  getAdminFlags, resolveFlag, removeUserAvatar,
} from '../api/admin'
import { CATEGORIES, LEGACY_TYPE_MAP } from '../constants/categories'
import { compressPhoto } from '../utils/compressPhoto'
import { showGlobalToast } from '../utils/toast'
import { getPhotoUrl } from '../utils/photo'
import TopBar from '../components/TopBar'
import Avatar from '../components/Avatar'

// ── Palette constants ─────────────────────────────────────────────────────────
const C = {
  brand:  '#C2410C',
  ink:    '#111111',
  bg:     '#FAFAF8',
  border: '#E4E2DD',
  tint:   '#F4ECE6',
  tint2:  '#E4D9CE',
}

// ── Severity display map ───────────────────────────────────────────────────────
const SEV = {
  dangerous: { label: 'Dangerous', bg: '#FEF2F2', text: '#8A1C12' },
  serious:   { label: 'Serious',   bg: '#FFFBEB', text: '#7A5200' },
  minor:     { label: 'Minor',     bg: '#F9FAFB', text: '#4B5563' },
  // legacy aliases
  high:      { label: 'Dangerous', bg: '#FEF2F2', text: '#8A1C12' },
  medium:    { label: 'Serious',   bg: '#FFFBEB', text: '#7A5200' },
  low:       { label: 'Minor',     bg: '#F9FAFB', text: '#4B5563' },
}

// ── Status display map ─────────────────────────────────────────────────────────
const STA = {
  pending:     { label: 'Open',        bg: '#FDE7E5', text: '#B42318' },
  in_progress: { label: 'In progress', bg: '#FFF1CC', text: '#7A5200' },
  fixed:       { label: 'Fixed',       bg: '#F0FDF4', text: '#15803D' },
}

// ── Flag reason display map (English only on the admin pages) ─────────────────
const REASON_LABEL = {
  spam:          'Spam',
  abuse:         'Abuse or harassment',
  personal_info: 'Personal information',
  false_info:    'False information',
  other:         'Other',
}

const FLAG_PAGE_LIMIT = 20
const RESOLUTION_LABEL = { hidden: 'hidden', dismissed: 'dismissed', restored: 'restored' }
const ACTION_TOAST = {
  hide:    'Hidden and flags closed.',
  dismiss: 'Flags dismissed.',
  restore: 'Restored and flags closed.',
}

// ── Heat layer ────────────────────────────────────────────────────────────────
function HeatLayer({ points }) {
  const map = useMap()
  const ref = useRef(null)
  useEffect(() => {
    if (!points.length) return
    ref.current = L.heatLayer(
      points.map(p => [p.lat, p.lng, p.intensity]),
      { radius: 35, blur: 20, maxZoom: 17,
        gradient: { 0.2: '#00ff00', 0.5: '#ffff00', 0.8: '#ff6600', 1.0: '#ff0000' } }
    ).addTo(map)
    return () => { if (ref.current) ref.current.remove() }
  }, [points, map])
  return null
}

// ── Badge ─────────────────────────────────────────────────────────────────────
function Badge({ bg, text, children }) {
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold"
      style={{ background: bg, color: text }}
    >
      {children}
    </span>
  )
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ value, label, color = C.ink, icon: Icon }) {
  return (
    <div
      className="rounded-2xl p-4 flex items-center gap-3"
      style={{ background: '#fff', border: `1px solid ${C.border}` }}
    >
      {Icon && (
        <span className="shrink-0" style={{ color }}>
          <Icon size={22} />
        </span>
      )}
      <div>
        <p className="text-2xl font-extrabold leading-none" style={{ color }}>
          {value ?? '—'}
        </p>
        <p className="text-xs font-semibold text-gray-600 mt-0.5">{label}</p>
      </div>
    </div>
  )
}

// ── Confirm modal ─────────────────────────────────────────────────────────────
function ConfirmModal({ report, onConfirm, onCancel }) {
  const [afterPhoto, setAfterPhoto]   = useState(null)
  const [preview, setPreview]         = useState(null)
  const [compressing, setCompressing] = useState(false)

  const handleFile = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    setCompressing(true)
    const ready = await compressPhoto(f)
    setCompressing(false)
    setAfterPhoto(ready)
    setPreview(URL.createObjectURL(ready))
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full"
        style={{ border: `1px solid ${C.border}` }}>
        <p className="text-lg font-bold mb-1" style={{ color: C.ink }}>Mark as Fixed?</p>
        <p className="text-sm text-gray-500 mb-4">
          <span className="font-medium text-gray-700">{report.title}</span>
          <br />
          <span className="text-xs">This will notify the reporter.</span>
        </p>

        <div className="mb-5">
          <p className="text-xs font-semibold text-gray-700 mb-2">
            After photo <span className="font-normal text-gray-400">(optional)</span>
          </p>
          {compressing ? (
            <div className="flex items-center gap-2 rounded-xl py-4 px-4"
              style={{ border: `1px solid ${C.border}`, background: C.bg }}>
              <span className="text-xs text-gray-500 font-medium animate-pulse">Compressing…</span>
            </div>
          ) : preview ? (
            <div className="relative rounded-xl overflow-hidden border mb-2"
              style={{ height: 120, borderColor: C.border }}>
              <img src={preview} alt="after" className="w-full h-full object-cover" />
              <button
                onClick={() => { setAfterPhoto(null); setPreview(null) }}
                className="absolute top-2 right-2 bg-white/80 rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold text-gray-600 hover:text-red-600"
              >✕</button>
            </div>
          ) : (
            <label
              className="flex items-center justify-center gap-2 border-2 border-dashed rounded-xl py-4 cursor-pointer transition-colors"
              style={{ borderColor: C.border }}
              onMouseEnter={e => e.currentTarget.style.borderColor = C.brand}
              onMouseLeave={e => e.currentTarget.style.borderColor = C.border}
            >
              <span className="text-xs text-gray-500 font-medium">Upload after photo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleFile} />
            </label>
          )}
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => onConfirm(afterPhoto)}
            disabled={compressing}
            className="flex-1 font-semibold py-2.5 rounded-xl text-sm transition-colors disabled:opacity-50 text-white"
            style={{ background: '#15803D' }}
          >
            Yes, Mark Fixed
          </button>
          <button
            onClick={onCancel}
            className="flex-1 font-semibold py-2.5 rounded-xl text-sm transition-colors"
            style={{ border: `1px solid ${C.border}`, color: C.ink, background: '#fff' }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Days open helper ──────────────────────────────────────────────────────────
function daysOpen(created_at) {
  if (!created_at) return '?'
  const ms = Date.now() - new Date(created_at.includes('Z') ? created_at : created_at + 'Z')
  const days = Math.max(0, Math.floor(ms / 86400000))
  return days === 0 ? 'today' : `${days}d`
}
// ── Readable category + subtype label ─────────────────────────────────────────
function formatCatType(report) {
  let catKey = report.category
  let subKey = report.subcategory
  // Fall back to legacy damage_type mapping
  if (!catKey && report.damage_type) {
    const mapped = LEGACY_TYPE_MAP[report.damage_type]
    if (mapped) { catKey = mapped[0]; subKey = mapped[1] }
  }
  if (!catKey) return report.title || '—'
  const cat = CATEGORIES[catKey]
  const catLabel = cat?.labelEn || catKey
  if (!subKey) return catLabel
  const sub = cat?.subtypes?.find(s => s.key === subKey)
  const subLabel = sub?.labelEn || subKey
  return `${catLabel}: ${subLabel}`
}

// ── Flag moderation panel ("Flags" tab) ───────────────────────────────────────
function FlagsPanel({ onResolved }) {
  const [status, setStatus]   = useState('open')  // 'open' | 'done'
  const [type, setType]       = useState('all')   // 'all' | 'report' | 'comment' | 'post' | 'suggestion'
  const [page, setPage]       = useState(1)
  const [items, setItems]     = useState([])
  const [total, setTotal]     = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [busyKey, setBusyKey] = useState(null)
  const [busyAvatar, setBusyAvatar] = useState(null)

  const getInitials = (name) => {
    if (!name) return '?'
    const parts = name.trim().split(/\s+/)
    if (parts.length === 1) return parts[0][0].toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }

  const handleRemoveAvatar = async (authorId, authorName) => {
    if (!window.confirm("Remove this user's profile photo? They will get a notification.")) return
    setBusyAvatar(authorId)
    try {
      await removeUserAvatar(authorId)
      showGlobalToast('Profile photo removed.', 'success')
      setItems(prev => prev.map(it =>
        it.content?.author_id === authorId
          ? { ...it, content: { ...it.content, author_avatar_url: null } }
          : it
      ))
    } catch (err) {
      showGlobalToast(
        err?.response?.data?.detail || 'Could not remove the photo. Try again.',
        'error'
      )
    } finally {
      setBusyAvatar(null)
    }
  }

  const fetchFlags = () => {
    setLoading(true)
    setError(null)
    getAdminFlags({ status, type, page, limit: FLAG_PAGE_LIMIT })
      .then(r => {
        setItems(r.data.items || [])
        setTotal(r.data.total || 0)
      })
      .catch(err => {
        setItems([])
        setTotal(0)
        setError(
          err?.response?.status
            ? `Failed to load flags (server error ${err.response.status}).`
            : 'Failed to load flags. Check your connection and try again.'
        )
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchFlags() }, [status, type, page])

  const resolve = async (item, action) => {
    if (
      action === 'hide' && item.target_type === 'report' &&
      !window.confirm('Hide this report from everyone except the owner and admins?')
    ) return
    if (
      action === 'hide' && item.target_type === 'post' &&
      !window.confirm('Hide this post from everyone except the owner and admins?')
    ) return
    const key = `${item.target_type}-${item.target_id}`
    setBusyKey(key)
    try {
      await resolveFlag(item.target_type, item.target_id, action)
      setItems(prev => prev.filter(it => `${it.target_type}-${it.target_id}` !== key))
      setTotal(prev => Math.max(0, prev - 1))
      onResolved()
      showGlobalToast(ACTION_TOAST[action], 'success')
    } catch (err) {
      const s = err?.response?.status
      showGlobalToast(
        err?.response?.data?.detail
          || (s ? `Could not update this flag (server error ${s}).` : 'Could not update this flag. Check your connection and try again.'),
        'error'
      )
      fetchFlags()
    } finally {
      setBusyKey(null)
    }
  }

  const pages = Math.max(1, Math.ceil(total / FLAG_PAGE_LIMIT))

  return (
    <div className="max-w-3xl w-full space-y-6">
      <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>

        {/* Filter row: status pills + type dropdown */}
        <div className="px-4 py-3 border-b flex flex-wrap gap-2 items-center" style={{ borderColor: C.border }}>
          {[['open', 'Open'], ['done', 'Done']].map(([v, l]) => (
            <button
              key={v}
              onClick={() => { setStatus(v); setPage(1) }}
              className="px-3 py-1 rounded-full text-xs font-semibold transition-colors"
              style={
                status === v
                  ? { background: C.brand, color: '#fff' }
                  : { background: C.tint, color: C.ink }
              }
            >{l}</button>
          ))}

          <div className="w-px h-4 bg-gray-200 mx-0.5 hidden sm:block" />

          <select
            value={type}
            onChange={e => { setType(e.target.value); setPage(1) }}
            className="border rounded-xl px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2"
            style={{ borderColor: C.border }}
          >
            <option value="all">All types</option>
            <option value="report">Reports</option>
            <option value="comment">Comments</option>
            <option value="post">Posts</option>
            <option value="suggestion">Suggestions</option>
          </select>
        </div>

        {/* Error state */}
        {loading ? (
          <div className="text-center py-10 text-sm text-gray-400">Loading…</div>
        ) : error ? (
          <div className="text-center py-10">
            <p className="text-sm font-semibold" style={{ color: '#B42318' }}>{error}</p>
            <button
              onClick={fetchFlags}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-1.5 rounded-xl transition-colors text-white"
              style={{ background: C.ink }}
            >
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-10 text-gray-400 text-sm">No flags to review.</div>
        ) : (
          <div className="divide-y" style={{ borderColor: C.border }}>
            {items.map(it => {
              const key      = `${it.target_type}-${it.target_id}`
              const isComment = it.target_type === 'comment'
              const isReport  = it.target_type === 'report'
              const isPost    = it.target_type === 'post'
              const isSuggestion = it.target_type === 'suggestion'
              const content  = it.content || {}
              const busy      = busyKey === key
              const reasons   = [...(it.reasons || [])].sort((a, b) => b.count - a.count)
              const mainReason = reasons[0]
              const moreCount  = reasons.length - 1

              // Parse photo_urls for posts (may be array, JSON string, null, or empty)
              let postPhotoUrls = []
              if (isPost && content.photo_urls) {
                if (Array.isArray(content.photo_urls)) {
                  postPhotoUrls = content.photo_urls
                } else if (typeof content.photo_urls === 'string') {
                  try { postPhotoUrls = JSON.parse(content.photo_urls) } catch { postPhotoUrls = [] }
                  if (!Array.isArray(postPhotoUrls)) postPhotoUrls = []
                }
              }

              const reportId   = isComment ? content.report_id : it.target_id
              const catLabel   = isReport ? (CATEGORIES[content.category]?.labelEn || content.category || '') : ''
              const area       = content.area_name || ''

              // Type label for chip
              const typeLabel = isComment ? 'Comment' : isReport ? 'Report' : isPost ? 'Post' : 'Suggestion'

              return (
                <div key={key} className="px-4 py-3">

                  {/* Top row: chips */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    <Badge bg={C.tint2} text="#6B4F3A">{typeLabel}</Badge>
                    {mainReason && (
                      <Badge bg={C.tint} text={C.ink}>
                        {REASON_LABEL[mainReason.reason] || mainReason.reason}
                      </Badge>
                    )}
                    {moreCount > 0 && <Badge bg={C.tint} text={C.ink}>+{moreCount} more</Badge>}
                    {(isComment || isSuggestion) && it.hidden_automatically && (
                      <Badge bg="#FDE7E5" text="#B42318">Hidden automatically</Badge>
                    )}
                  </div>

                  {/* Body */}
                  {isComment ? (
                    <div className="mb-2">
                      <p
                        className="rounded-xl px-3 py-2 text-sm break-words"
                        style={{ background: C.bg, border: `1px solid ${C.border}`, color: C.ink }}
                      >
                        {content.text || '(no text)'}
                      </p>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                        <MessageSquare size={12} />
                        Written by <span className="font-medium text-gray-700">{content.author_name || '(unknown)'}</span>
                        on report #{content.report_id}
                      </p>
                    </div>
                  ) : isReport ? (
                    <div className="flex gap-3 mb-2 items-start">
                      {content.photo_url && (
                        <div
                          className="shrink-0 rounded-lg overflow-hidden bg-gray-100"
                          style={{ width: 56, height: 56 }}
                        >
                          <img src={getPhotoUrl(content.photo_url)} alt="" className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                          {catLabel && <span>{catLabel}</span>}
                          {area && <span>·</span>}
                          {area && <span>{area}</span>}
                          <span>·</span>
                          <span className="text-gray-400">#{it.target_id}</span>
                        </div>
                        <p className="text-sm font-semibold break-words" style={{ color: C.ink }}>
                          {content.title || '(untitled)'}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Reported by <span className="font-medium text-gray-700">{content.reporter_name || '(unknown)'}</span>
                        </p>
                      </div>
                    </div>
                  ) : isPost ? (
                    <div className="mb-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500 mb-1">
                        {content.topic && (
                          <span
                            className="px-2 py-0.5 rounded-full font-semibold"
                            style={{ background: C.tint2, color: '#6B4F3A' }}
                          >{content.topic}</span>
                        )}
                        {area && <span>{area}</span>}
                        <span className="text-gray-400">#{it.target_id}</span>
                      </div>
                      <p
                        className="rounded-xl px-3 py-2 text-sm break-words"
                        style={{ background: C.bg, border: `1px solid ${C.border}`, color: C.ink }}
                      >
                        {content.text || '(no text)'}
                      </p>
                      {postPhotoUrls.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {postPhotoUrls.map((url, i) => {
                            const resolved = getPhotoUrl(url)
                            if (!resolved) return null
                            return (
                              <div
                                key={i}
                                className="shrink-0 rounded-lg overflow-hidden bg-gray-100"
                                style={{ width: 56, height: 56 }}
                              >
                                <img src={resolved} alt="" className="w-full h-full object-cover" />
                              </div>
                            )
                          })}
                        </div>
                      )}
                      <p className="text-xs text-gray-500 mt-1">
                        By <span className="font-medium text-gray-700">{content.author_name || '(unknown)'}</span>
                      </p>
                    </div>
                  ) : (
                    /* suggestion */
                    <div className="mb-2">
                      <p
                        className="rounded-xl px-3 py-2 text-sm break-words"
                        style={{ background: C.bg, border: `1px solid ${C.border}`, color: C.ink }}
                      >
                        {content.text || '(no text)'}
                      </p>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                        <MessageSquare size={12} />
                        By <span className="font-medium text-gray-700">{content.author_name || '(unknown)'}</span>
                        on post #{content.post_id}
                      </p>
                    </div>
                  )}

                  {/* Avatar removal row */}
                  {content.author_id && content.author_avatar_url && (
                    <div className="flex flex-wrap items-center gap-2 mb-2 mt-1">
                      <Avatar
                        size={36}
                        url={content.author_avatar_url}
                        initials={getInitials(content.author_name || content.reporter_name)}
                      />
                      <span className="text-xs text-gray-500">
                        Profile photo of {content.author_name || content.reporter_name || '(unknown)'}
                      </span>
                      <button
                        onClick={() => handleRemoveAvatar(content.author_id, content.author_name || content.reporter_name)}
                        disabled={busyAvatar === content.author_id}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 rounded-xl transition-colors disabled:opacity-50 min-h-[44px]"
                        style={{ border: `1px solid ${C.border}`, color: C.ink, background: '#fff' }}
                      >
                        <Trash2 size={13} /> Remove photo
                      </button>
                    </div>
                  )}

                  {/* Flag summary */}
                  <div className="text-xs text-gray-500 space-y-1">
                    <p>
                      {it.flag_count} flag{it.flag_count !== 1 ? 's' : ''} · latest {timeAgo(it.latest_at)}
                    </p>
                    {(it.flags || []).length > 0 && (
                      <p className="break-words">
                        Flagged by {(it.flags || [])
                          .map(f => `${f.flagger_name}${f.details ? `: "${f.details}"` : ''}`)
                          .join(', ')}
                      </p>
                    )}
                    {status === 'done' && (
                      <p>
                        Done: {RESOLUTION_LABEL[it.resolution] || it.resolution || 'resolved'}
                        {it.handled_by_name && (
                          <> · Handled by <span className="font-medium text-gray-700">{it.handled_by_name}</span></>
                        )}
                        {it.handled_at && <> · {timeAgo(it.handled_at)}</>}
                      </p>
                    )}
                    {status === 'open' && (isReport || isPost) && (
                      <p>
                        {isPost
                          ? 'Posts are never hidden automatically. Only you can hide this.'
                          : 'Reports are never hidden automatically. Only you can hide a report.'}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {status === 'open' && (
                      <>
                        <button
                          onClick={() => resolve(it, 'hide')}
                          disabled={busy}
                          className="text-xs font-semibold px-4 rounded-xl transition-colors disabled:opacity-50 text-white min-h-[44px]"
                          style={{ background: C.brand }}
                        >{it.is_hidden ? 'Keep hidden' : 'Hide'}</button>
                        {!it.is_hidden ? (
                          <button
                            onClick={() => resolve(it, 'dismiss')}
                            disabled={busy}
                            className="text-xs font-semibold px-4 rounded-xl transition-colors disabled:opacity-50 min-h-[44px]"
                            style={{ border: `1px solid ${C.border}`, color: C.ink, background: '#fff' }}
                          >Dismiss flag</button>
                        ) : (
                          <button
                            onClick={() => resolve(it, 'restore')}
                            disabled={busy}
                            className="text-xs font-semibold px-4 rounded-xl transition-colors disabled:opacity-50 min-h-[44px]"
                            style={{ border: `1px solid ${C.border}`, color: C.ink, background: '#fff' }}
                          >Restore</button>
                        )}
                      </>
                    )}
                    <Link
                      to={
                        isComment ? `/reports/${content.report_id}` :
                        isReport  ? `/reports/${it.target_id}` :
                        isPost    ? `/posts/${it.target_id}` :
                        `/posts/${content.post_id}`
                      }
                      className="inline-flex items-center justify-center text-xs font-semibold px-4 rounded-xl transition-colors min-h-[44px]"
                      style={{ background: C.tint, color: C.brand }}
                    >View</Link>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Pagination */}
        <div
          className="px-4 py-3 border-t flex items-center justify-between text-xs text-gray-500"
          style={{ borderColor: C.border }}
        >
          <span>{items.length} shown</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="flex items-center gap-1 px-3 py-1 rounded-lg border transition-colors disabled:opacity-40"
              style={{ borderColor: C.border }}
            ><ChevronLeft size={13} /> Previous</button>
            <span>Page {page} of {pages}</span>
            <button
              onClick={() => setPage(p => Math.min(pages, p + 1))}
              disabled={page >= pages}
              className="flex items-center gap-1 px-3 py-1 rounded-lg border transition-colors disabled:opacity-40"
              style={{ borderColor: C.border }}
            >Next <ChevronRight size={13} /></button>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-gray-400">
        Who flagged is visible to admins only. The author never sees it.
      </p>
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [stats,        setStats]        = useState(null)
  const [reports,      setReports]      = useState([])
  const [reportsError, setReportsError] = useState(null)
  const [heat,         setHeat]         = useState([])
  const [loading,      setLoading]      = useState(true)
  const [updating,     setUpdating]     = useState(null)
  const [confirm,      setConfirm]      = useState(null)
  const [exporting,    setExporting]    = useState(false)

  // Top-level tab: "reports" (existing admin content) | "flags"
  const [tab, setTab] = useState('reports')
  const [openTotal, setOpenTotal] = useState(0)

  // Filters
  const [sevFilter, setSevFilter] = useState('')
  const [staFilter, setStaFilter] = useState('')
  const [search,    setSearch]    = useState('')
  const [page,      setPage]      = useState(1)

  // Phone-number visibility per report
  const [shownPhones, setShownPhones] = useState({})

  const fetchReports = () => {
    const params = { sort: 'newest', page, limit: 20 }
    if (sevFilter) params.severity = sevFilter
    if (staFilter) params.status   = staFilter
    if (search)    params.search   = search
    setReportsError(null)
    getAdminReports(params)
      .then(r => setReports(r.data))
      .catch(err => {
        setReports([])
        setReportsError(
          err?.response?.status
            ? `Failed to load reports (server error ${err.response.status}).`
            : 'Failed to load reports. Check your connection and try again.'
        )
      })
  }

  useEffect(() => {
    Promise.all([
      getAdminStats().then(r => setStats(r.data)),
      getHeatmapData().then(r => setHeat(r.data)),
      getAdminFlags({ status: 'open', limit: 1 })
        .then(r => setOpenTotal(r.data.open_total || 0))
        .catch(() => {}),
    ]).finally(() => setLoading(false))
  }, [])

  useEffect(() => { fetchReports() }, [sevFilter, staFilter, search, page])

  const doStatusUpdate = async (report, status, afterPhoto = null) => {
    setUpdating(report.id)
    try {
      const res = await updateStatus(report.id, status, afterPhoto)
      setReports(prev => prev.map(r => r.id === report.id ? res.data : r))
      if (stats) getAdminStats().then(r => setStats(r.data))
    } finally {
      setUpdating(null)
      setConfirm(null)
    }
  }

  const handleExport = async () => {
    setExporting(true)
    try {
      const res = await exportCsv()
      const url = URL.createObjectURL(new Blob([res.data]))
      const a   = document.createElement('a')
      a.href    = url
      a.download = `tolesathi_reports_${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } finally { setExporting(false) }
  }

  // "Needs attention": top 3 OPEN (pending) reports by severity then upvotes desc
  const sevScore = { dangerous: 3, serious: 2, minor: 1, high: 3, medium: 2, low: 1 }
  const needsAttention = [...reports]
    .filter(r => r.status === 'pending')
    .sort((a, b) => {
      const diff = (sevScore[b.severity] || 0) - (sevScore[a.severity] || 0)
      return diff !== 0 ? diff : b.upvotes - a.upvotes
    })
    .slice(0, 3)

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen" style={{ background: C.bg }}>
      <p className="text-sm text-gray-400">Loading…</p>
    </div>
  )

  return (
    <div className="min-h-screen" style={{ background: C.bg }}>
      <TopBar />
      {confirm && (
        <ConfirmModal
          report={confirm}
          onConfirm={photo => doStatusUpdate(confirm, 'fixed', photo)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {/* ── Two-column layout (desktop) / single column (phone) ── */}
      <div className="max-w-7xl mx-auto px-4 py-6">

        {/* Top-level tabs: Reports / Flags */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <button
            onClick={() => setTab('reports')}
            className="px-4 py-2 rounded-full text-sm font-semibold transition-colors min-h-[44px]"
            style={
              tab === 'reports'
                ? { background: C.brand, color: '#fff' }
                : { background: '#fff', color: C.ink, border: `1px solid ${C.border}` }
            }
          >Reports</button>
          <button
            onClick={() => setTab('flags')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold transition-colors min-h-[44px]"
            style={
              tab === 'flags'
                ? { background: C.brand, color: '#fff' }
                : { background: '#fff', color: C.ink, border: `1px solid ${C.border}` }
            }
          >
            <Flag size={14} /> Flags
            {openTotal > 0 && (
              <span
                className="inline-flex items-center justify-center rounded-full text-xs font-bold"
                style={{ background: '#FDE7E5', color: '#B42318', minWidth: 20, height: 20, padding: '0 6px' }}
              >{openTotal}</span>
            )}
          </button>
        </div>

        {tab === 'flags' ? (
          <FlagsPanel onResolved={() => setOpenTotal(n => Math.max(0, n - 1))} />
        ) : (
        <div className="flex flex-col lg:flex-row gap-6">

          {/* ════════════════ LEFT / MAIN COLUMN ════════════════ */}
          <div className="flex-1 min-w-0 space-y-6">

            {/* 1. Stat counts row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard
                value={stats?.pending}
                label="Open"
                color="#B42318"
                icon={AlertTriangle}
              />
              <StatCard
                value={stats?.in_progress}
                label="In progress"
                color="#7A5200"
                icon={Clock}
              />
              <StatCard
                value={stats?.fixed}
                label="Fixed"
                color="#15803D"
                icon={CheckCircle2}
              />
              <StatCard
                value={stats?.total_reports}
                label="All reports"
                color={C.ink}
                icon={FileText}
              />
            </div>

            {/* 2. Report list */}
            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>

              {/* Filter + search bar */}
              <div className="px-4 py-3 border-b flex flex-wrap gap-2 items-center" style={{ borderColor: C.border }}>
                {/* Status filter tabs */}
                {[
                  ['', 'All'],
                  ['pending', 'Open'],
                  ['in_progress', 'In progress'],
                  ['fixed', 'Fixed'],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    onClick={() => { setStaFilter(v); setPage(1) }}
                    className="px-3 py-1 rounded-full text-xs font-semibold transition-colors"
                    style={
                      staFilter === v
                        ? { background: C.brand, color: '#fff' }
                        : { background: C.tint, color: C.ink }
                    }
                  >{l}</button>
                ))}

                <div className="w-px h-4 bg-gray-200 mx-0.5 hidden sm:block" />

                {/* Severity dropdown */}
                <select
                  value={sevFilter}
                  onChange={e => { setSevFilter(e.target.value); setPage(1) }}
                  className="border rounded-xl px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2"
                  style={{ borderColor: C.border, focusRingColor: C.brand }}
                >
                  <option value="">All severities</option>
                  <option value="dangerous">Dangerous</option>
                  <option value="serious">Serious</option>
                  <option value="minor">Minor</option>
                </select>

                {/* Search */}
                <input
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1) }}
                  placeholder="Search…"
                  className="border rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:ring-2 w-32"
                  style={{ borderColor: C.border }}
                />

                {/* CSV Export */}
                <button
                  onClick={handleExport}
                  disabled={exporting}
                  className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-60 text-white"
                  style={{ background: C.ink }}
                >
                  <Download size={13} />
                  {exporting ? 'Exporting…' : 'CSV'}
                </button>
              </div>

              {/* Error state */}
              {reportsError ? (
                <div className="text-center py-10">
                  <p className="text-sm font-semibold" style={{ color: '#B42318' }}>{reportsError}</p>
                  <button
                    onClick={fetchReports}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-1.5 rounded-xl transition-colors text-white"
                    style={{ background: C.ink }}
                  >
                    <RefreshCw size={12} /> Retry
                  </button>
                </div>
              ) : reports.length === 0 ? (
                <div className="text-center py-10 text-gray-400 text-sm">
                  No reports match your filters
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: C.border }}>
                  {reports.map(r => {
                    const sev  = SEV[r.severity] || SEV.minor
                    const sta  = STA[r.status]   || STA.pending
                    const busy = updating === r.id
                    const catType = formatCatType(r)
                    const area = r.area_name || r.address || ''

                    return (
                      <div key={r.id} className="flex gap-3 px-4 py-3 items-start hover:bg-[#FAFAF8]">
                        {/* Thumbnail */}
                        <div
                          className="shrink-0 rounded-lg overflow-hidden bg-gray-100"
                          style={{ width: 56, height: 56 }}
                        >
                          {r.photo_url ? (
                            <img src={r.photo_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-300">
                              <FileText size={20} />
                            </div>
                          )}
                        </div>

                        {/* Body */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span className="text-xs font-semibold"
                              style={{ color: C.ink }}>
                              {catType}
                            </span>
                            {r.is_anonymous && (
                              <span className="text-xs px-1.5 py-0.5 rounded-full font-medium"
                                style={{ background: C.tint2, color: '#6B4F3A' }}>
                                Anonymous
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500 mb-1">
                            {area && <span>{area}</span>}
                            {area && <span>·</span>}
                            <span>{timeAgo(r.created_at)}</span>
                            <span>·</span>
                            <span className="text-gray-400">#{r.id}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge bg={sta.bg} text={sta.text}>{sta.label}</Badge>
                            <Badge bg={sev.bg} text={sev.text}>{sev.label}</Badge>
                          </div>

                          {/* Reporter */}
                          <div className="mt-1 text-xs text-gray-500 flex items-center gap-2">
                            {r.reporter?.name && (
                              <span className="font-medium text-gray-700">{r.reporter.name}</span>
                            )}
                            {r.reporter?.phone && (
                              shownPhones[r.id] ? (
                                <span className="flex items-center gap-1">
                                  {r.reporter.phone}
                                  <button
                                    onClick={() => setShownPhones(prev => ({ ...prev, [r.id]: false }))}
                                    className="text-gray-400 hover:text-gray-600"
                                    title="Hide phone"
                                  ><EyeOff size={12} /></button>
                                </span>
                              ) : (
                                <button
                                  onClick={() => setShownPhones(prev => ({ ...prev, [r.id]: true }))}
                                  className="flex items-center gap-1 text-gray-400 hover:text-gray-700 transition-colors"
                                >
                                  <Eye size={12} /> Show phone
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="shrink-0 flex flex-col gap-1 items-end">
                          {(r.status === 'pending') && (
                            <button
                              onClick={() => doStatusUpdate(r, 'in_progress')}
                              disabled={busy}
                              className="text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                              style={{ background: '#FFF1CC', color: '#7A5200' }}
                            >Start work</button>
                          )}
                          {r.status === 'in_progress' && (
                            <button
                              onClick={() => setConfirm(r)}
                              disabled={busy}
                              className="text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                              style={{ background: '#F0FDF4', color: '#15803D' }}
                            >Mark fixed</button>
                          )}
                          <Link
                            to={`/reports/${r.id}`}
                            className="text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap"
                            style={{ background: C.tint, color: C.brand }}
                          >View</Link>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Pagination */}
              <div
                className="px-4 py-3 border-t flex items-center justify-between text-xs text-gray-500"
                style={{ borderColor: C.border }}
              >
                <span>{reports.length} shown</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="flex items-center gap-1 px-3 py-1 rounded-lg border transition-colors disabled:opacity-40"
                    style={{ borderColor: C.border }}
                  ><ChevronLeft size={13} /> Previous</button>
                  <span>Page {page}</span>
                  <button
                    onClick={() => setPage(p => p + 1)}
                    disabled={reports.length < 20}
                    className="flex items-center gap-1 px-3 py-1 rounded-lg border transition-colors disabled:opacity-40"
                    style={{ borderColor: C.border }}
                  >Next <ChevronRight size={13} /></button>
                </div>
              </div>
            </div>
          </div>

          {/* ════════════════ RIGHT / SIDEBAR COLUMN ════════════════ */}
          <div className="w-full lg:w-72 shrink-0 space-y-5">

            {/* 3. Needs attention */}
            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
              <div className="px-4 py-3 border-b" style={{ borderColor: C.border }}>
                <h2 className="font-bold text-sm flex items-center gap-1.5" style={{ color: C.ink }}>
                  <Flame size={15} style={{ color: C.brand }} /> Needs attention
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">Top 3 open by severity then upvotes</p>
              </div>
              <div className="divide-y" style={{ borderColor: C.border }}>
                {needsAttention.length === 0 ? (
                  <p className="text-center py-6 text-sm text-gray-400">No open reports</p>
                ) : needsAttention.map((r, i) => {
                  const sev = SEV[r.severity] || SEV.minor
                  const catType = formatCatType(r)
                  return (
                    <Link
                      key={r.id}
                      to={`/reports/${r.id}`}
                      className="block px-4 py-3 hover:bg-[#FAFAF8] transition-colors"
                    >
                      <div className="flex items-start gap-2">
                        <span className="text-xs font-black text-gray-300 w-5 shrink-0 mt-0.5">#{i + 1}</span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate" style={{ color: C.ink }}>
                            {catType}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <Badge bg={sev.bg} text={sev.text}>{sev.label}</Badge>
                            <span className="text-xs text-gray-400">
                              {r.upvotes} upvote{r.upvotes !== 1 ? 's' : ''}
                            </span>
                            <span className="text-xs text-gray-400">
                              {daysOpen(r.created_at) === 'today' ? 'today' : `${daysOpen(r.created_at)} open`}
                            </span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>

            {/* 4. Hotspots heatmap */}
            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
              <div className="px-4 py-3 border-b" style={{ borderColor: C.border }}>
                <h2 className="font-bold text-sm flex items-center gap-1.5" style={{ color: C.ink }}>
                  <MapPin size={15} style={{ color: C.brand }} /> Hotspots
                </h2>
              </div>
              <div style={{ height: 220 }}>
                <MapContainer
                  center={[27.7172, 85.324]}
                  zoom={12}
                  style={{ height: '100%', width: '100%' }}
                  scrollWheelZoom={false}
                  zoomControl={true}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  {heat.length > 0 && <HeatLayer points={heat} />}
                </MapContainer>
              </div>
            </div>

            {/* 5. Stats row */}
            <div
              className="rounded-2xl px-4 py-3 flex items-center justify-around gap-3"
              style={{ background: C.tint, border: `1px solid ${C.tint2}` }}
            >
              <div className="flex items-center gap-2">
                <Users size={16} style={{ color: C.brand }} />
                <div>
                  <p className="text-lg font-extrabold leading-none" style={{ color: C.ink }}>
                    {stats?.total_users ?? '—'}
                  </p>
                  <p className="text-xs text-gray-500">Users</p>
                </div>
              </div>
              <div className="w-px h-8 bg-[#E4D9CE]" />
              <div className="flex items-center gap-2">
                <TrendingUp size={16} style={{ color: C.brand }} />
                <div>
                  <p className="text-lg font-extrabold leading-none" style={{ color: C.ink }}>
                    {stats?.reports_this_week ?? '—'}
                  </p>
                  <p className="text-xs text-gray-500">This week</p>
                </div>
              </div>
            </div>

          </div>
        </div>
        )}

        {/* Disclaimer footer */}
        <p className="text-center text-xs text-gray-400 mt-8 pb-4">
          Tole Sathi is run by citizens. It is not an official government system.
        </p>
      </div>
    </div>
  )
}
