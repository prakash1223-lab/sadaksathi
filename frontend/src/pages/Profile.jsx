/**
 * Profile.jsx — Tole Sathi Profile page (redesigned)
 *
 * Sections (phone order):
 *  1. Header card    — avatar, name, member since, edit profile, settings
 *  2. My numbers     — total reports, upvotes, open/in-progress/fixed counts
 *  3. My reports     — latest 3 with photo, category, area, time-ago, status
 *  4. Level card     — level name, progress bar, rank
 *  5. Account card   — links + log out
 *
 * Desktop (≥1024px): two columns
 *   Left:  Header, Level, Account
 *   Right: My numbers, My reports
 */

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Pencil,
  Settings as SettingsIcon,
  Lock,
  ChevronRight,
  LogOut,
  FileText,
  Loader2,
  X,
  Check,
  Eye,
} from 'lucide-react'
import { getProfile, updateProfile } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { t } from '../i18n'
import { timeAgo, formatMonthYear } from '../utils/time'
import { CATEGORIES, LEGACY_TYPE_MAP } from '../constants/categories'
import TopBar from '../components/TopBar'
import Avatar from '../components/Avatar'

// ── Level thresholds ─────────────────────────────────────────────────────────
const LEVELS = [
  { min: 500, key: 'levelLegend',        next: null,              nextPts: 500 },
  { min: 301, key: 'levelCommunityHero', next: 'levelLegend',     nextPts: 500 },
  { min: 151, key: 'levelRoadWarrior',   next: 'levelCommunityHero', nextPts: 301 },
  { min: 51,  key: 'levelActiveCitizen', next: 'levelRoadWarrior',   nextPts: 151 },
  { min: 0,   key: 'levelNewReporter',   next: 'levelActiveCitizen', nextPts: 51  },
]

function getLevel(score) {
  return LEVELS.find((l) => score >= l.min) || LEVELS[LEVELS.length - 1]
}

// ── Nepali numeral conversion ─────────────────────────────────────────────────
function toNe(n) {
  return String(n).replace(/\d/g, (c) => '०१२३४५६७८९'[c])
}

function fmt(n, lang) {
  return lang === 'ne' ? toNe(n) : String(n)
}

// ── Category label (translated) ───────────────────────────────────────────────
function getCategoryLabel(report, lang) {
  // v2 reports have category field; v1 (legacy) have only damage_type
  const catKey = report.category || (LEGACY_TYPE_MAP[report.damage_type] && LEGACY_TYPE_MAP[report.damage_type][0]) || ''
  const subKey = report.subcategory || (LEGACY_TYPE_MAP[report.damage_type] && LEGACY_TYPE_MAP[report.damage_type][1]) || ''
  const cat = CATEGORIES[catKey]
  if (!cat) {
    // Fall back to raw damage_type with underscores replaced
    return (report.damage_type || report.category || '').replace(/_/g, ' ')
  }
  if (subKey) {
    const sub = cat.subtypes.find((s) => s.key === subKey)
    if (sub) return lang === 'ne' ? sub.labelNp : sub.labelEn
  }
  return lang === 'ne' ? cat.labelNp : cat.labelEn
}

// ── Status badge styles ───────────────────────────────────────────────────────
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

// ── Inline edit modal ─────────────────────────────────────────────────────────
function EditModal({ user, lang, onClose, onSaved }) {
  const [form, setForm] = useState({ name: user.name || '', email: user.email || '' })
  const [err, setErr]   = useState('')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setErr('')
    if (!form.name.trim()) { setErr(lang === 'ne' ? 'नाम आवश्यक छ' : 'Name is required'); return }
    setSaving(true)
    try {
      const res = await updateProfile({ name: form.name.trim(), email: form.email.trim() || null })
      onSaved(res.data)
    } catch (e) {
      setErr(e.response?.data?.detail || t('updateFailed', lang))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-sadak-card rounded-2xl border border-sadak-border shadow-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-sadak-text">{t('editProfile', lang)}</h2>
          <button onClick={onClose} className="text-sadak-muted hover:text-sadak-text transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-sadak-muted mb-1">{t('fullNameLabel', lang)}</label>
            <input
              className="w-full border border-sadak-border rounded-lg px-3 py-2 text-sm text-sadak-text bg-sadak-card focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-sadak-muted mb-1">{t('emailLabel', lang)}</label>
            <input
              type="email"
              className="w-full border border-sadak-border rounded-lg px-3 py-2 text-sm text-sadak-text bg-sadak-card focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </div>
        </div>

        {err && <p className="mt-2 text-xs text-[#B42318]">{err}</p>}

        <div className="flex gap-2 mt-4">
          <button
            onClick={onClose}
            className="flex-1 border border-sadak-border text-sadak-muted text-sm font-medium py-2 rounded-lg hover:bg-sadak-tint transition-colors"
          >
            {t('cancel', lang)}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 bg-[#C2410C] text-white text-sm font-medium py-2 rounded-lg hover:bg-[#111111] transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {saving ? t('saving', lang) : t('saveChanges', lang)}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ msg, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div className="fixed top-4 right-4 z-[200] bg-sadak-ink text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg flex items-center gap-2">
      <Check size={14} className="text-[#C2410C]" />
      {msg}
    </div>
  )
}

// ── Shared card wrapper ───────────────────────────────────────────────────────
function Card({ children, className = '' }) {
  return (
    <div className={`bg-sadak-card border border-sadak-border rounded-2xl overflow-hidden ${className}`}>
      {children}
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function Profile() {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const { lang } = useSettings()

  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [toast, setToast]     = useState('')

  useEffect(() => {
    getProfile()
      .then((res) => setData(res.data))
      .catch(() => navigate('/login'))
      .finally(() => setLoading(false))
  }, [navigate])

  const handleSaved = (updatedUser) => {
    setData((d) => ({ ...d, user: { ...d.user, ...updatedUser } }))
    setEditing(false)
    setToast(t('profileUpdated', lang))
  }

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  // Loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-sadak-page">
        <Loader2 size={28} className="animate-spin text-[#C2410C]" />
      </div>
    )
  }

  if (!data) return null

  const { user, stats, reports = [], rank } = data

  // Level
  const score = stats?.impact_score ?? 0
  const level = getLevel(score)
  const levelMin = level.min
  const pct = level.next
    ? Math.min(100, Math.round(((score - levelMin) / (level.nextPts - levelMin)) * 100))
    : 100

  // Status counts
  const pendingCount     = stats?.pending     ?? 0
  const inProgressCount  = stats?.in_progress ?? 0
  const fixedCount       = stats?.fixed       ?? 0
  const totalCount       = stats?.total_reports ?? 0
  const upvotesCount     = stats?.total_upvotes_received ?? 0

  // Latest 3 reports
  const latest3 = reports.slice(0, 3)

  return (
    <div className="min-h-screen bg-sadak-page pb-24">
      <TopBar />
      {toast && <Toast msg={toast} onClose={() => setToast('')} />}
      {editing && (
        <EditModal
          user={user}
          lang={lang}
          onClose={() => setEditing(false)}
          onSaved={handleSaved}
        />
      )}

      {/* ── Layout container ── */}
      {/*
        Mobile: single flex column, cards stacked in order-1…5 via CSS order.
        Desktop (lg): two side-by-side flex columns, each stacking independently.
        "contents" on the column wrappers means they're invisible on mobile so
        the cards participate in the parent flex order directly.
        On lg the wrappers become real flex columns.
      */}
      <div className="max-w-5xl mx-auto px-4 pt-5 flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-5">

        {/* ── Left column: Header (1), Level (4), Account (5) ── */}
        <div className="contents lg:flex lg:flex-col lg:gap-5 lg:w-[45%] lg:shrink-0">

          {/* 1. Header card */}
          <Card className="order-1 lg:order-none">
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <Avatar url={user.avatar_url} initials={user.avatar_initials} size={56} variant="brand" />
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setEditing(true)}
                    className="flex items-center gap-1.5 text-xs font-medium text-sadak-text border border-sadak-border px-3 py-1.5 rounded-lg hover:bg-sadak-tint transition-colors"
                  >
                    <Pencil size={12} />
                    {t('editProfile', lang)}
                  </button>
                  <Link
                    to="/settings"
                    className="flex items-center gap-1.5 text-xs font-medium text-sadak-text border border-sadak-border px-3 py-1.5 rounded-lg hover:bg-sadak-tint transition-colors"
                  >
                    <SettingsIcon size={12} />
                    {t('settings', lang)}
                  </Link>
                </div>
              </div>
              <div className="mt-3">
                <p className="text-base font-semibold text-sadak-text leading-tight">{user.name}</p>
                {user.email && (
                  <p className="text-xs text-sadak-muted mt-0.5">{user.email}</p>
                )}
                {user.joined_date && (
                  <p className="text-xs text-sadak-muted mt-1">
                    {t('memberSince', lang)} {formatMonthYear(user.joined_date, lang)}
                  </p>
                )}
                {user.public_id && (
                  <Link
                    to={`/u/${user.public_id}`}
                    className="inline-flex items-center gap-1 -mb-2 min-h-[44px] text-xs text-[#C2410C] dark:text-[#FB923C] hover:underline"
                  >
                    <Eye size={12} />
                    {t('publicProfileSeeAsOthers', lang)}
                  </Link>
                )}
              </div>
            </div>
          </Card>

          {/* 4. Level card */}
          <Card className="order-4 lg:order-none">
            <div className="p-5">
              <p className="text-xs font-semibold text-sadak-muted uppercase tracking-wide mb-3">
                {t('levelTitle', lang)}
              </p>
              <div className="flex items-baseline justify-between mb-1">
                <span className="text-base font-semibold text-sadak-text">
                  {t(level.key, lang)}
                </span>
                <span className="text-sm font-semibold text-[#C2410C]">
                  {fmt(score, lang)} {t('points', lang)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#F4ECE6] overflow-hidden mb-2">
                <div
                  className="h-full rounded-full bg-[#C2410C] transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {level.next ? (
                <p className="text-xs text-sadak-muted">
                  {t('pointsToNextLevel', lang)
                    .replace('{n}', fmt(level.nextPts - score, lang))
                    .replace('{level}', t(level.next, lang))}
                </p>
              ) : (
                <p className="text-xs text-[#C2410C] font-medium">{t('legendComplete', lang)}</p>
              )}
              {rank != null && (
                <p className="text-xs text-sadak-muted mt-1">
                  {t('leaderboardRank', lang).replace('{n}', fmt(rank, lang))}
                </p>
              )}
            </div>
          </Card>

          {/* 5. Account card */}
          <Card className="order-5 lg:order-none">
            <div className="px-5 pt-5 pb-2">
              <p className="text-xs font-semibold text-sadak-muted uppercase tracking-wide">
                {t('accountTitle', lang)}
              </p>
            </div>
            <div className="divide-y divide-sadak-border">
              <Link
                to="/my-reports"
                className="flex items-center justify-between px-5 py-3.5 hover:bg-sadak-tint transition-colors"
              >
                <div className="flex items-center gap-3 text-sm font-medium text-sadak-text">
                  <FileText size={16} className="text-sadak-muted" />
                  {t('myReportsLink', lang)}
                </div>
                <ChevronRight size={16} className="text-sadak-muted" />
              </Link>
              <Link
                to="/settings"
                className="flex items-center justify-between px-5 py-3.5 hover:bg-sadak-tint transition-colors"
              >
                <div className="flex items-center gap-3 text-sm font-medium text-sadak-text">
                  <SettingsIcon size={16} className="text-sadak-muted" />
                  {t('settingsPassword', lang)}
                </div>
                <ChevronRight size={16} className="text-sadak-muted" />
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-sadak-text hover:bg-sadak-tint transition-colors"
              >
                <LogOut size={16} className="text-sadak-muted" />
                {t('logOut', lang)}
              </button>
            </div>
          </Card>

        </div>{/* end left column */}

        {/* ── Right column: Numbers (2), Reports (3) ── */}
        <div className="contents lg:flex lg:flex-col lg:gap-5 lg:flex-1 lg:min-w-0">

          {/* 2. My numbers card */}
          <Card className="order-2 lg:order-none">
            <div className="p-5">
              <p className="text-xs font-semibold text-sadak-muted uppercase tracking-wide mb-3">
                {t('myNumbers', lang)}
              </p>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="bg-sadak-tint rounded-xl p-3">
                  <p className="text-2xl font-bold text-[#C2410C]">{totalCount}</p>
                  <p className="text-xs text-sadak-muted mt-0.5">{t('totalReports', lang)}</p>
                </div>
                <div className="bg-sadak-tint rounded-xl p-3">
                  <p className="text-2xl font-bold text-[#C2410C]">{upvotesCount}</p>
                  <p className="text-xs text-sadak-muted mt-0.5">{t('upvotesReceived', lang)}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#FDE7E5] rounded-xl p-3 text-center">
                  <p className="text-xl font-bold text-[#B42318]">{pendingCount}</p>
                  <p className="text-xs text-[#B42318] font-medium mt-0.5">
                    {STATUS_STYLE.pending.label[lang] || STATUS_STYLE.pending.label.en}
                  </p>
                </div>
                <div className="bg-[#FFF1CC] rounded-xl p-3 text-center">
                  <p className="text-xl font-bold text-[#7A5200]">{inProgressCount}</p>
                  <p className="text-xs text-[#7A5200] font-medium mt-0.5">
                    {STATUS_STYLE.in_progress.label[lang] || STATUS_STYLE.in_progress.label.en}
                  </p>
                </div>
                <div className="bg-[#F0FDF4] rounded-xl p-3 text-center">
                  <p className="text-xl font-bold text-[#15803D]">{fixedCount}</p>
                  <p className="text-xs text-[#15803D] font-medium mt-0.5">
                    {STATUS_STYLE.fixed.label[lang] || STATUS_STYLE.fixed.label.en}
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {/* 3. My reports card */}
          <Card className="order-3 lg:order-none">
            <div className="p-5 pb-3">
              <p className="text-xs font-semibold text-sadak-muted uppercase tracking-wide">
                {t('myReports', lang)}
              </p>
            </div>

            {latest3.length === 0 ? (
              <div className="px-5 pb-5 text-center">
                <p className="text-sm text-sadak-muted mb-3">{t('noReportsYet', lang)}</p>
                <Link
                  to="/report/new"
                  className="inline-flex items-center gap-2 bg-[#C2410C] text-white text-sm font-medium px-4 py-2 rounded-lg hover:bg-sadak-ink transition-colors"
                >
                  {t('reportNow', lang)}
                </Link>
              </div>
            ) : (
              <>
                <div className="divide-y divide-sadak-border">
                  {latest3.map((report) => {
                    const areaName = lang === 'ne' && report.area_name_ne
                      ? report.area_name_ne
                      : report.area_name || ''
                    return (
                      <Link
                        key={report.id}
                        to={`/reports/${report.id}`}
                        className="flex items-start gap-3 px-5 py-3.5 hover:bg-sadak-tint transition-colors"
                      >
                        <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-sadak-border">
                          {report.photo_url ? (
                            <img src={report.photo_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-sadak-muted">
                              <FileText size={20} />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-sadak-text leading-snug truncate">
                              {getCategoryLabel(report, lang)}
                            </p>
                            <StatusBadge status={report.status} lang={lang} />
                          </div>
                          {areaName && (
                            <p className="text-xs text-sadak-muted mt-0.5 truncate">{areaName}</p>
                          )}
                          <p className="text-xs text-sadak-muted mt-0.5">{timeAgo(report.created_at, lang)}</p>
                          {report.is_anonymous && (
                            <div className="flex items-center gap-1 mt-1">
                              <Lock size={10} className="text-sadak-muted shrink-0" />
                              <span className="text-xs text-sadak-muted">{t('anonymousNote', lang)}</span>
                            </div>
                          )}
                        </div>
                      </Link>
                    )
                  })}
                </div>
                <div className="px-5 py-3 border-t border-[#E4E2DD]">
                  <Link
                    to="/my-reports"
                    className="flex items-center justify-center gap-1.5 text-sm font-medium text-[#C2410C] hover:text-[#111111] transition-colors"
                  >
                    {t('seeAllReports', lang).replace('{n}', fmt(totalCount, lang))}
                    <ChevronRight size={15} />
                  </Link>
                </div>
              </>
            )}
          </Card>

        </div>{/* end right column */}

      </div>
    </div>
  )
}
