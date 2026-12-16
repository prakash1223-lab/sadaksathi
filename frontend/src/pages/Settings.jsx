/**
 * Settings.jsx — Tole Sathi Settings page (Palette B / sadak.* tokens)
 *
 * Sections: Profile · Privacy · Notifications · My data · Account · (Delete) · About
 * Desktop: sticky left sidebar with scroll-spy, content max-w-[720px]
 * Mobile:  back arrow header, stacked cards, BottomNav active on /settings
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ChevronLeft, ChevronRight, Lock, Check,
  AlertTriangle, User as UserIcon, Sun, Moon, Monitor, Camera,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import {
  getProfile, updateProfile, updatePassword,
  updateNotifications, updatePrivacy, updateAccount,
  getContributions, deleteAccount,
} from '../api/settings'
import { removeAvatar } from '../api/auth'
import TopBar from '../components/TopBar'
import Avatar from '../components/Avatar'
import AvatarEditor from '../components/AvatarEditor'
import { showGlobalToast } from '../utils/toast'

// ── Version from package.json ─────────────────────────────────────────────────
// __APP_VERSION__ is injected at build time by vite.config.js (define plugin).
// eslint-disable-next-line no-undef
const APP_VERSION = (typeof __APP_VERSION__ !== 'undefined') ? __APP_VERSION__ : '1.1.1'

// ── i18n strings ──────────────────────────────────────────────────────────────
const I18N = {
  settings:            { en: 'Settings',              ne: 'सेटिङ' },
  profile:             { en: 'Profile',               ne: 'प्रोफाइल' },
  privacy:             { en: 'Privacy',               ne: 'गोपनीयता' },
  notifications:       { en: 'Notifications',         ne: 'सूचनाहरू' },
  mydata:              { en: 'My data',               ne: 'मेरो डेटा' },
  appearance:          { en: 'Appearance',            ne: 'रूप' },
  account:             { en: 'Account',               ne: 'खाता' },
  about:               { en: 'About',                 ne: 'बारेमा' },
  profileSub:          { en: 'Your name and contact details.',
                         ne: 'तपाईंको नाम र सम्पर्क विवरण।' },
  privacySub:          { en: 'You decide what other people can see.',
                         ne: 'अरूले के देख्न सक्छन् भनेर तपाईं निर्णय गर्नुहुन्छ।' },
  notifSub:            { en: 'Updates about your own reports.',
                         ne: 'आफ्नै रिपोर्टका अपडेटहरू।' },
  mydataSub:           { en: 'What you have contributed so far.',
                         ne: 'अहिलेसम्म तपाईंले योगदान गर्नुभएको।' },
  appearanceSub:       { en: 'Light or dark mode.',
                         ne: 'उज्यालो वा अँध्यारो थिम।' },
  accountSub:          { en: 'Language and sign-in.',
                         ne: 'भाषा र साइन-इन।' },
  aboutSub:            { en: 'App info and legal links.',
                         ne: 'एपको जानकारी र कानुनी लिङ्कहरू।' },
  fullName:            { en: 'Full name',             ne: 'पूरा नाम' },
  displayName:         { en: 'Display name',          ne: 'प्रदर्शन नाम' },
  displayNameHelper:   { en: 'optional — shown on your reports if you choose to show your name',
                         ne: 'वैकल्पिक — नाम देखाउन छनौट गर्दा रिपोर्टमा देखिन्छ' },
  phone:               { en: 'Phone number',          ne: 'फोन नम्बर' },
  phoneHelper:         { en: 'To change your number we will need to send a verification code. This is coming later.',
                         ne: 'नम्बर परिवर्तन गर्न प्रमाणीकरण कोड आवश्यक हुन्छ। यो पछि आउँदैछ।' },
  email:               { en: 'Email',                 ne: 'इमेल' },
  emailOptional:       { en: 'Optional',              ne: 'वैकल्पिक' },
  emailErr:            { en: 'Enter a valid email',   ne: 'मान्य इमेल हाल्नुस्' },
  saved:               { en: 'Saved',                 ne: 'सेभ' },
  saving:              { en: 'Saving…',               ne: 'सेभ गर्दै…' },
  showName:            { en: 'Show my name',          ne: 'मेरो नाम देखाउनुस्' },
  showNameHelper:      { en: 'Your display name appears on reports you submit.',
                         ne: 'तपाईंले पठाएका रिपोर्टमा प्रदर्शन नाम देखिन्छ।' },
  stayAnon:            { en: 'Stay anonymous',        ne: 'गुमनाम रहनुस्' },
  stayAnonHelper:      { en: 'Anonymous reports are hidden from the public. Only moderators can see them.',
                         ne: 'गुमनाम रिपोर्टहरू सार्वजनिकबाट लुकाइन्छन्। केवल मोडेरेटरले मात्र देख्न सक्छन्।' },
  exactLoc:            { en: 'Exact location',        ne: 'सटीक स्थान' },
  exactLocHelper:      { en: 'The pin is placed where you marked it.',
                         ne: 'पिन तपाईंले चिन्ह लगाएको ठाँउमा राखिन्छ।' },
  approxLoc:           { en: 'Approximate location',  ne: 'अनुमानित स्थान' },
  approxLocHelper:     { en: 'The pin is offset by about 500 m to protect your privacy. The position is consistent for each report.',
                         ne: 'तपाईंको गोपनीयता सुरक्षित गर्न पिन लगभग ५०० मिटर सार्दिन्छ। प्रत्येक रिपोर्टको स्थान स्थिर रहन्छ।' },
  leaderboard:         { en: 'Show me on the leaderboard', ne: 'लिडरबोर्डमा देखाउनुस्' },
  leaderboardHelper:   { en: 'Your name and your report count will be shown to others. This is off until you turn it on.',
                         ne: 'तपाईंको नाम र रिपोर्ट संख्या अरूले देख्न सक्छन्। तपाईंले खोले सम्म यो बन्द रहन्छ।' },
  statusUpdates:       { en: 'Status updates',        ne: 'स्थिति अपडेट' },
  statusUpdatesHelper: { en: 'When one of your reports changes to In Progress or Fixed.',
                         ne: 'तपाईंको कुनै रिपोर्ट In Progress वा Fixed भयो भने।' },
  moreAlerts:          { en: 'More alerts, such as new reports near you, will appear here when they are available.',
                         ne: 'तपाईंको नजिकका नयाँ रिपोर्टहरू जस्ता थप अलर्टहरू उपलब्ध हुँदा यहाँ देखिनेछन्।' },
  reports:             { en: 'Reports',               ne: 'रिपोर्टहरू' },
  upvotesRcv:          { en: 'Upvotes received',      ne: 'अपभोट प्राप्त' },
  fixed:               { en: 'Fixed',                 ne: 'ठीक गरिएका' },
  english:             { en: 'English',               ne: 'English' },
  nepali:              { en: 'नेपाली',                ne: 'नेपाली' },
  themeLight:          { en: 'Light',                 ne: 'उज्यालो' },
  themeDark:           { en: 'Dark',                  ne: 'अँध्यारो' },
  themeSystem:         { en: 'System',                ne: 'प्रणाली' },
  changePassword:      { en: 'Change password',       ne: 'पासवर्ड परिवर्तन गर्नुस्' },
  currentPwd:          { en: 'Current password',      ne: 'हालको पासवर्ड' },
  newPwd:              { en: 'New password',           ne: 'नयाँ पासवर्ड' },
  confirmPwd:          { en: 'Confirm new password',  ne: 'नयाँ पासवर्ड पुष्टि गर्नुस्' },
  pwdMin8:             { en: 'Minimum 8 characters',  ne: 'कम्तीमा ८ अक्षर' },
  pwdMismatch:         { en: 'Passwords do not match', ne: 'पासवर्ड मेल खाएन' },
  pwdIncorrect:        { en: 'Current password is incorrect', ne: 'हालको पासवर्ड गलत छ' },
  updatePassword:      { en: 'Update password',       ne: 'पासवर्ड अपडेट गर्नुस्' },
  cancel:              { en: 'Cancel',                ne: 'रद्द गर्नुस्' },
  logOut:              { en: 'Log out',               ne: 'लग आउट' },
  deleteAccount:       { en: 'Delete account',        ne: 'खाता मेट्नुस्' },
  deleteDesc:          { en: 'This permanently deletes your account and your reports, and removes you from the leaderboard. This cannot be undone.',
                         ne: 'यसले तपाईंको खाता र रिपोर्टहरू स्थायी रूपमा मेट्छ र तपाईंलाई लिडरबोर्डबाट हटाउँछ। यो पूर्ववत् गर्न सकिँदैन।' },
  deleteBtn:           { en: 'Delete my account',     ne: 'मेरो खाता मेट्नुस्' },
  deleteForever:       { en: 'Delete forever',        ne: 'सधैंका लागि मेट्नुस्' },
  confirmWithPwd:      { en: 'Confirm with password', ne: 'पासवर्डसँग पुष्टि गर्नुस्' },
  typeDelete:          { en: 'Type DELETE to confirm', ne: 'पुष्टि गर्न DELETE टाइप गर्नुस्' },
  cancelBtn:           { en: 'Cancel',                ne: 'रद्द गर्नुस्' },
  privacyPolicy:       { en: 'Privacy policy',        ne: 'गोपनीयता नीति' },
  termsOfUse:          { en: 'Terms of use',          ne: 'प्रयोगका शर्तहरू' },
  contactUs:           { en: 'Contact us',            ne: 'हामीलाई सम्पर्क गर्नुस्' },
  appVersion:          { en: 'App version',           ne: 'एप संस्करण' },
  footerNote:          { en: 'Tole Sathi reports are shared by citizens and are not official government complaints.',
                         ne: 'टोलसाथीका रिपोर्टहरू नागरिकहरूले साझा गर्छन् र सरकारी उजुरी होइनन्।' },
  deleteAccountQ:      { en: 'Delete your account?',  ne: 'खाता मेटाउने?' },
  deleteModal:         { en: 'This will permanently delete your account, all reports, and remove you from the leaderboard.',
                         ne: 'यसले तपाईंको खाता, सबै रिपोर्टहरू मेट्छ र लिडरबोर्डबाट हटाउँछ।' },
  cannotUndo:          { en: 'This cannot be undone.', ne: 'यो पूर्ववत् गर्न सकिँदैन।' },
  connectionErr:       { en: 'Connection error, try again.', ne: 'कनेक्शन त्रुटि, फेरि प्रयास गर्नुस्।' },
  profileSaveErr:      { en: 'Could not save. Check your connection.',
                         ne: 'सेभ गर्न सकिएन। कनेक्शन जाँच्नुस्।' },
  changePhoto:         { en: 'Change photo',          ne: 'फोटो बदल्नुहोस्' },
  removePhoto:         { en: 'Remove photo',           ne: 'फोटो हटाउनुहोस्' },
  photoHelper1:        { en: 'Your photo shows next to your name. If you have no photo, your initials are shown. Photos are hidden when you stay anonymous or hide your name.',
                         ne: 'तपाईंको फोटो नामको छेउमा देखिन्छ। फोटो नभएमा आद्याक्षर देखाइन्छ। गुमनाम रहँदा वा नाम लुकाउँदा फोटो देखिँदैन।' },
  photoHelper2:        { en: 'Allowed: JPG, PNG or WebP. We make it small and remove hidden data, such as the location where it was taken.',
                         ne: 'अनुमति: JPG, PNG वा WebP। हामी फोटो सानो बनाउँछौं र छानिएको स्थान जस्ता लुकेका डेटा हटाउँछौं।' },
  photoHiddenNote:     { en: 'Your photo is hidden from other people because you hide your name.',
                         ne: 'तपाईंले नाम लुकाउनुभएकाले तपाईंको फोटो अरूले देख्न सक्दैनन्।' },
  removeFailed:        { en: 'Could not remove photo. Please try again.',
                         ne: 'फोटो हटाउन सकिएन। फेरि प्रयास गर्नुहोस्।' },
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function inits(n = '') {
  const p = n.trim().split(' ').filter(Boolean)
  if (p.length >= 2) return (p[0][0] + p[p.length - 1][0]).toUpperCase()
  return n.slice(0, 2).toUpperCase() || '?'
}

function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
}

// ── Saved pill ────────────────────────────────────────────────────────────────
function SavedPill({ visible }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-sadak-brand bg-sadak-tint text-sm font-medium px-2.5 py-0.5 rounded-full transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      aria-live="polite"
    >
      <Check size={12} strokeWidth={2.5} />
      Saved
    </span>
  )
}

// ── Toggle (role="switch") ─────────────────────────────────────────────────────
function Toggle({ value, onChange, label, helper, id }) {
  const handleClick = () => onChange(!value)
  return (
    <div className="flex items-start justify-between py-4 border-b border-sadak-border last:border-0 gap-4">
      <div className="flex-1 min-w-0">
        <label
          htmlFor={id}
          className="block text-[15px] font-semibold text-sadak-text cursor-pointer"
        >
          {label}
        </label>
        {helper && (
          <p className="text-sm text-sadak-muted mt-0.5 leading-relaxed">{helper}</p>
        )}
      </div>
      <button
        id={id}
        role="switch"
        aria-checked={value}
        onClick={handleClick}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 mt-0.5
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2
          ${value ? 'bg-sadak-brand' : 'bg-sadak-border'}`}
        style={{ minHeight: 44, minWidth: 44 }}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200
            ${value ? 'translate-x-5' : ''}`}
        />
      </button>
    </div>
  )
}

// ── Card ──────────────────────────────────────────────────────────────────────
function Card({ id, title, titleNe, subtitle, subtitleNe, children, lang, border, className = '' }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  return (
    <div
      id={id}
      className={`bg-sadak-card rounded-2xl border shadow-sm overflow-hidden mb-4 scroll-mt-20 ${
        border || 'border-sadak-border'
      } ${className}`}
    >
      {title && (
        <div className="px-6 py-4 border-b border-sadak-border">
          <p className="font-bold text-sadak-text text-base">{t(title, titleNe || title)}</p>
          {subtitle && (
            <p className="text-sm text-sadak-muted mt-0.5 leading-relaxed">
              {t(subtitle, subtitleNe || subtitle)}
            </p>
          )}
        </div>
      )}
      <div className="px-6 py-5">{children}</div>
    </div>
  )
}

// ── Field ──────────────────────────────────────────────────────────────────────
function Field({ label, helper, error, children, htmlFor, className = '' }) {
  return (
    <div className={`mb-4 last:mb-0 ${className}`}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="block text-sm font-semibold text-sadak-text mb-1"
        >
          {label}
        </label>
      )}
      {children}
      {error && (
        <p className="mt-1 text-sm text-red-500">{error}</p>
      )}
      {!error && helper && (
        <p className="mt-1 text-sm text-sadak-muted leading-relaxed">{helper}</p>
      )}
    </div>
  )
}

// ── Radio option row ──────────────────────────────────────────────────────────
function RadioOption({ selected, onClick, label, helper, id, name }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      id={id}
      onClick={onClick}
      className={`w-full flex items-start gap-3 p-4 rounded-xl border-2 mb-2 last:mb-0 text-left transition-colors
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-1
        ${selected
          ? 'border-sadak-brand bg-sadak-tint'
          : 'border-sadak-border bg-sadak-card hover:border-sadak-brand/40'
        }`}
      style={{ minHeight: 44 }}
    >
      {/* Radio circle */}
      <span
        className={`mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center
          ${selected ? 'border-sadak-brand bg-sadak-brand' : 'border-sadak-border bg-sadak-card'}`}
      >
        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
      </span>
      <div className="flex-1 min-w-0">
        <span className={`text-sm font-semibold ${selected ? 'text-sadak-brand' : 'text-sadak-text'}`}>
          {label}
        </span>
        {helper && (
          <p className="text-sm text-sadak-muted mt-0.5 leading-relaxed">{helper}</p>
        )}
      </div>
    </button>
  )
}

// ── Skeleton ───────────────────────────────────────────────────────────────────
function Skel() {
  return (
    <div className="bg-sadak-card rounded-2xl border border-sadak-border p-6 mb-4 animate-pulse">
      <div className="h-5 bg-sadak-border rounded w-1/3 mb-4" />
      <div className="space-y-3">
        <div className="h-10 bg-sadak-tint rounded-xl" />
        <div className="h-10 bg-sadak-tint rounded-xl" />
        <div className="h-10 bg-sadak-tint rounded-xl w-4/5" />
      </div>
    </div>
  )
}

// ── NAV items for sidebar ─────────────────────────────────────────────────────
const SIDEBAR_NAV = [
  { id: 'profile',       labelEn: 'Profile',        labelNe: 'प्रोफाइल' },
  { id: 'privacy',       labelEn: 'Privacy',        labelNe: 'गोपनीयता' },
  { id: 'notifications', labelEn: 'Notifications',  labelNe: 'सूचनाहरू' },
  { id: 'mydata',        labelEn: 'My data',        labelNe: 'मेरो डेटा' },
  { id: 'appearance',    labelEn: 'Appearance',     labelNe: 'रूप' },
  { id: 'account',       labelEn: 'Account',        labelNe: 'खाता' },
  { id: 'about',         labelEn: 'About',          labelNe: 'बारेमा' },
]

// ── Main component ─────────────────────────────────────────────────────────────
export default function Settings() {
  const { user, logout, updateUser } = useAuth()
  const { lang, setLang: setContextLang, theme, setTheme } = useSettings()
  const navigate = useNavigate()

  // Language: synced from context (which reads localStorage + account API)
  const t = (key) => I18N[key]?.[lang] ?? I18N[key]?.en ?? key

  // ── Loading state ──
  const [loading, setLoading] = useState(true)

  // ── Sidebar active section ──
  const [activeSection, setActiveSection] = useState('profile')

  // ── Profile state ──
  const [profileName, setProfileName]           = useState('')
  const [profileDisplayName, setProfileDisplayName] = useState('')
  const [profilePhone, setProfilePhone]         = useState('')
  const [profileEmail, setProfileEmail]         = useState('')
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(null)
  const [emailErr, setEmailErr]                 = useState('')
  const [profileSaved, setProfileSaved]         = useState(false)
  // Refs holding the last server-confirmed values for revert on save failure
  const savedNameRef        = useRef('')
  const savedDisplayNameRef = useRef('')
  const savedEmailRef       = useRef('')
  const [profileNameErr, setProfileNameErr]           = useState('')
  const [profileDisplayNameErr, setProfileDisplayNameErr] = useState('')
  const [profileEmailSaveErr, setProfileEmailSaveErr] = useState('')

  // ── AvatarEditor modal ──
  const [showAvatarEditor, setShowAvatarEditor] = useState(false)

  // ── Privacy state ──
  const [privAnonymous, setPrivAnonymous]       = useState(false)
  const [privShowName, setPrivShowName]         = useState(true)
  const [privExact, setPrivExact]               = useState(true)
  const [privBlur, setPrivBlur]                 = useState(false)
  const [privLeaderboard, setPrivLeaderboard]   = useState(false)
  const [privSaved, setPrivSaved]               = useState(false)
  const [privErr, setPrivErr]                   = useState('')

  // ── Notifications state ──
  const [notifStatus, setNotifStatus]           = useState(true)
  const [notifSaved, setNotifSaved]             = useState(false)

  // ── Contributions ──
  const [contrib, setContrib] = useState(null)

  // ── Account state ──
  const [acctLang, setAcctLang]                 = useState('en')
  const [acctSaved, setAcctSaved]               = useState(false)
  const [hasPassword, setHasPassword]           = useState(true)
  const [showPwdForm, setShowPwdForm]           = useState(false)
  const [pwdCurrent, setPwdCurrent]             = useState('')
  const [pwdNew, setPwdNew]                     = useState('')
  const [pwdConfirm, setPwdConfirm]             = useState('')
  const [pwdErr, setPwdErr]                     = useState('')
  const [pwdSaving, setPwdSaving]               = useState(false)
  const [pwdSaved, setPwdSaved]                 = useState(false)

  // ── Delete modal ──
  const [delModal, setDelModal]                 = useState(false)
  const [delPass, setDelPass]                   = useState('')
  const [delErr, setDelErr]                     = useState('')
  const [delLoading, setDelLoading]             = useState(false)

  // ── Load all on mount ──────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([getProfile(), getContributions()])
      .then(([pRes, cRes]) => {
        const p = pRes.data
        setProfileName(p.name || '')
        setProfileDisplayName(p.display_name || '')
        setProfilePhone(p.phone || '')
        setProfileEmail(p.email || '')
        setProfileAvatarUrl(p.avatar_url || null)
        setHasPassword(p.has_password !== false)
        // Seed saved-value refs so revert on failure works
        savedNameRef.current        = p.name || ''
        savedDisplayNameRef.current = p.display_name || ''
        savedEmailRef.current       = p.email || ''

        const priv = p.privacy || {}
        setPrivAnonymous(!!priv.anonymous)
        setPrivShowName(priv.show_name !== false)
        setPrivExact(priv.exact_location !== false)
        setPrivBlur(!!priv.blur_location)
        setPrivLeaderboard(priv.leaderboard === true)

        const notif = p.notifications || {}
        setNotifStatus(notif.status_updates !== false)

        const acct = p.account || {}
        const savedLang = acct.language || localStorage.getItem('sadak_lang') || 'en'
        setAcctLang(savedLang)
        setContextLang(savedLang)

        setContrib(cRes.data)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  // ── Scroll-spy via IntersectionObserver ───────────────────────────────────
  const sectionIds = SIDEBAR_NAV.map((n) => n.id).concat(['delete', 'about'])
  useEffect(() => {
    if (loading) return
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActiveSection(e.target.id)
        })
      },
      { threshold: 0.2, rootMargin: '0px 0px -50% 0px' }
    )
    sectionIds.forEach((id) => {
      const el = document.getElementById(id)
      if (el) obs.observe(el)
    })
    return () => obs.disconnect()
  }, [loading])

  const scrollTo = (id) => {
    setActiveSection(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // ── Saved pill helper ──────────────────────────────────────────────────────
  const flashSaved = useCallback((setter) => {
    setter(true)
    setTimeout(() => setter(false), 2000)
  }, [])

  // ── Profile save (on blur) ─────────────────────────────────────────────────
  const saveProfileField = async (patch) => {
    // Clear any prior per-field errors
    if ('name' in patch)         setProfileNameErr('')
    if ('display_name' in patch) setProfileDisplayNameErr('')
    if ('email' in patch)        setProfileEmailSaveErr('')
    try {
      await updateProfile(patch)
      // Update saved refs so future failures revert to the newly confirmed value
      if ('name' in patch)         savedNameRef.current        = patch.name        ?? ''
      if ('display_name' in patch) savedDisplayNameRef.current = patch.display_name ?? ''
      if ('email' in patch)        savedEmailRef.current       = patch.email        ?? ''
      flashSaved(setProfileSaved)
    } catch {
      // Revert to the last server-confirmed value and show an inline error
      if ('name' in patch) {
        setProfileName(savedNameRef.current)
        setProfileNameErr(t('profileSaveErr'))
      }
      if ('display_name' in patch) {
        setProfileDisplayName(savedDisplayNameRef.current)
        setProfileDisplayNameErr(t('profileSaveErr'))
      }
      if ('email' in patch) {
        setProfileEmail(savedEmailRef.current)
        setProfileEmailSaveErr(t('profileSaveErr'))
      }
    }
  }

  // ── Avatar upload / remove ─────────────────────────────────────────────────
  const handleAvatarUploaded = (url) => {
    setProfileAvatarUrl(url)
    updateUser({ avatar_url: url })
    flashSaved(setProfileSaved)
  }

  const handleAvatarRemoved = () => {
    setProfileAvatarUrl(null)
    updateUser({ avatar_url: null })
    flashSaved(setProfileSaved)
  }

  const handleDirectRemove = async () => {
    try {
      await removeAvatar()
      handleAvatarRemoved()
    } catch (err) {
      const msg = err.response?.data?.detail || t('removeFailed')
      showGlobalToast(msg, 'error')
    }
  }

  const handleEmailBlur = async () => {
    const v = profileEmail.trim()
    if (v && !isValidEmail(v)) {
      setEmailErr(t('emailErr'))
      return
    }
    setEmailErr('')
    setProfileEmailSaveErr('')
    await saveProfileField({ email: v || null })
  }

  // ── Privacy save (on change) ───────────────────────────────────────────────
  const savePrivacy = async (patch) => {
    setPrivErr('')
    try {
      await updatePrivacy(patch)
      flashSaved(setPrivSaved)
    } catch {
      setPrivErr('Could not save. Check your connection.')
    }
  }

  const handleNameAppearance = async (isAnon) => {
    if (isAnon) {
      setPrivAnonymous(true)
      setPrivShowName(false)
      await savePrivacy({ anonymous: true, show_name: false })
    } else {
      setPrivAnonymous(false)
      setPrivShowName(true)
      await savePrivacy({ anonymous: false, show_name: true })
    }
  }

  const handleLocationChoice = async (isExact) => {
    if (isExact) {
      setPrivExact(true)
      setPrivBlur(false)
      await savePrivacy({ exact_location: true, blur_location: false })
    } else {
      setPrivExact(false)
      setPrivBlur(true)
      await savePrivacy({ exact_location: false, blur_location: true })
    }
  }

  const handleLeaderboard = async (val) => {
    const prev = privLeaderboard
    setPrivLeaderboard(val)
    try {
      await updatePrivacy({ leaderboard: val })
      flashSaved(setPrivSaved)
    } catch {
      setPrivLeaderboard(prev)
      setPrivErr('Could not save. Check your connection.')
    }
  }

  // ── Notifications save ─────────────────────────────────────────────────────
  const handleNotifStatus = async (val) => {
    const prev = notifStatus
    setNotifStatus(val)
    try {
      await updateNotifications({ status_updates: val })
      flashSaved(setNotifSaved)
    } catch {
      setNotifStatus(prev)
    }
  }

  // ── Account language ───────────────────────────────────────────────────────
  const handleLangChange = (l) => {
    setAcctLang(l)
    // setContextLang handles localStorage + account API save
    setContextLang(l)
    flashSaved(setAcctSaved)
  }

  // ── Password change ────────────────────────────────────────────────────────
  const handlePasswordSubmit = async (e) => {
    e.preventDefault()
    setPwdErr('')
    if (pwdNew.length < 8) { setPwdErr(t('pwdMin8')); return }
    if (pwdNew !== pwdConfirm) { setPwdErr(t('pwdMismatch')); return }
    setPwdSaving(true)
    try {
      await updatePassword({ current_password: pwdCurrent, new_password: pwdNew })
      setPwdCurrent(''); setPwdNew(''); setPwdConfirm('')
      setShowPwdForm(false)
      flashSaved(setPwdSaved)
    } catch (err) {
      const msg = err.response?.data?.detail || t('pwdIncorrect')
      setPwdErr(msg)
    } finally {
      setPwdSaving(false)
    }
  }

  // ── Log out ────────────────────────────────────────────────────────────────
  const handleLogout = () => {
    logout()
    navigate('/')
  }

  // ── Delete account ─────────────────────────────────────────────────────────
  const doDelete = async () => {
    setDelErr('')
    setDelLoading(true)
    const payload = hasPassword ? { password: delPass } : { confirm: delPass }
    try {
      await deleteAccount(payload)
      logout()
      navigate('/')
    } catch (err) {
      const msg = err.response?.data?.detail || ''
      setDelErr(!err.response ? t('connectionErr') : msg || 'Failed to delete account.')
    } finally {
      setDelLoading(false)
    }
  }

  // ── Loading state ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-sadak-page">
        <div className="max-w-6xl mx-auto px-4 py-10 flex gap-8">
          <div className="w-56 hidden lg:block"><Skel /></div>
          <div className="flex-1">{[1, 2, 3].map((i) => <Skel key={i} />)}</div>
        </div>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-sadak-page">
      <TopBar />

      {/* ── Delete modal ── */}
      {delModal && (
        <div className="fixed inset-0 bg-sadak-text/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-sadak-card rounded-2xl shadow-2xl w-full max-w-md p-7 border border-sadak-border">
            <div className="w-12 h-12 bg-red-50 dark:bg-red-950 rounded-full flex items-center justify-center mb-4">
              <AlertTriangle size={22} className="text-red-700" strokeWidth={2} />
            </div>
            <h3 className="font-bold text-sadak-text text-xl mb-2">{t('deleteAccountQ')}</h3>
            <p className="text-sm text-sadak-muted leading-relaxed mb-1">{t('deleteModal')}</p>
            <p className="text-sm font-semibold text-red-700 mb-6">{t('cannotUndo')}</p>

            {hasPassword ? (
              <div className="mb-3">
                <label
                  htmlFor="del-pwd"
                  className="block text-xs font-bold text-sadak-text uppercase tracking-wide mb-2"
                >
                  {t('confirmWithPwd')}
                </label>
                <input
                  id="del-pwd"
                  type="password"
                  value={delPass}
                  onChange={(e) => { setDelPass(e.target.value); setDelErr('') }}
                  placeholder="••••••••"
                  className="w-full border border-sadak-border bg-sadak-card text-sadak-text rounded-xl px-4 py-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand transition-all"
                />
              </div>
            ) : (
              <div className="mb-3">
                <label
                  htmlFor="del-confirm"
                  className="block text-xs font-bold text-sadak-text uppercase tracking-wide mb-2"
                >
                  {t('typeDelete')}
                </label>
                <input
                  id="del-confirm"
                  type="text"
                  value={delPass}
                  onChange={(e) => { setDelPass(e.target.value); setDelErr('') }}
                  placeholder="DELETE"
                  className="w-full border border-sadak-border bg-sadak-card text-sadak-text rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 transition-all"
                />
              </div>
            )}

            {delErr && (
              <p className="text-sm text-red-600 font-medium mb-4 bg-red-50 dark:bg-red-950 rounded-lg px-3 py-2">
                {delErr}
              </p>
            )}

            <div className="flex gap-3 mt-6">
              <button
                onClick={doDelete}
                disabled={delLoading || (hasPassword ? !delPass : delPass !== 'DELETE')}
                className="flex-1 bg-red-700 hover:bg-red-900 disabled:opacity-50 text-white font-bold py-3 rounded-xl text-sm transition-colors min-h-[44px]"
              >
                {delLoading ? 'Deleting…' : t('deleteForever')}
              </button>
              <button
                onClick={() => { setDelModal(false); setDelPass(''); setDelErr('') }}
                className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-3 rounded-xl text-sm hover:bg-sadak-tint transition-colors min-h-[44px]"
              >
                {t('cancelBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── AvatarEditor modal ── */}
      {showAvatarEditor && (
        <AvatarEditor
          hasPhoto={!!profileAvatarUrl}
          lang={lang}
          onClose={() => setShowAvatarEditor(false)}
          onUploaded={handleAvatarUploaded}
          onRemoved={handleAvatarRemoved}
        />
      )}

      <div className="max-w-6xl mx-auto px-4 py-6 lg:py-10 flex gap-8">

        {/* ── Desktop sidebar ── */}
        <aside className="hidden lg:block w-56 shrink-0">
          <div className="sticky top-10">
            <p className="text-xs font-bold text-sadak-muted uppercase tracking-widest mb-3 px-3">
              {t('settings')}
            </p>
            <nav>
              {SIDEBAR_NAV.map((item) => {
                const isActive = activeSection === item.id
                const label = lang === 'ne' ? item.labelNe : item.labelEn
                return (
                  <button
                    key={item.id}
                    onClick={() => scrollTo(item.id)}
                    className={`w-full text-left flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-all mb-0.5
                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand
                      ${isActive
                        ? 'border-l-2 border-sadak-brand bg-sadak-tint text-sadak-brand font-semibold pl-2.5'
                        : 'text-sadak-muted hover:text-sadak-text hover:bg-sadak-tint/50'
                      }`}
                    style={{ minHeight: 44 }}
                  >
                    {label}
                  </button>
                )
              })}
            </nav>
          </div>
        </aside>

        {/* ── Main content ── */}
        <main className="flex-1 min-w-0 max-w-[720px]">

          {/* ════════════════════════════════════════
              SECTION 1 — Profile
          ════════════════════════════════════════ */}
          <Card
            id="profile"
            title={t('profile')}
            lang={lang}
            subtitle={t('profileSub')}
          >
            {/* Avatar block */}
            <div className="flex flex-col items-center gap-3 mb-6 md:flex-row md:items-center md:gap-4">
              {/* Avatar with camera badge */}
              <div className="relative shrink-0">
                <Avatar
                  url={profileAvatarUrl}
                  initials={inits(profileName || user?.name || '')}
                  size={96}
                  variant="brand"
                />
                {/* Camera badge button */}
                <button
                  aria-label={t('changePhoto')}
                  onClick={() => setShowAvatarEditor(true)}
                  className="absolute bottom-0 right-0 w-11 h-11 flex items-center justify-center rounded-full text-white ring-[3px] ring-white dark:ring-sadak-card shadow-sm transition-opacity hover:opacity-90"
                  style={{ background: '#C2410C' }}
                >
                  <Camera size={18} strokeWidth={2} />
                </button>
              </div>

              {/* Name / phone */}
              <div className="flex-1 min-w-0 text-center md:text-left">
                <p className="font-semibold text-sadak-text">{profileName || user?.name || ''}</p>
                <p className="text-sm text-sadak-muted">{profilePhone}</p>
              </div>

              <div className="md:ml-auto">
                <SavedPill visible={profileSaved} />
              </div>
            </div>

            {/* Change / Remove photo buttons */}
            <div className="flex gap-3 mb-3">
              <button
                onClick={() => setShowAvatarEditor(true)}
                className="flex-1 border border-sadak-border text-sadak-text font-semibold py-2.5 rounded-xl text-sm hover:bg-sadak-tint transition-colors"
                style={{ minHeight: 44 }}
              >
                {t('changePhoto')}
              </button>
              {profileAvatarUrl && (
                <button
                  onClick={handleDirectRemove}
                  className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-2.5 rounded-xl text-sm hover:bg-sadak-tint transition-colors"
                  style={{ minHeight: 44 }}
                >
                  {t('removePhoto')}
                </button>
              )}
            </div>

            {/* Helper text */}
            <p className="text-sm text-sadak-muted leading-relaxed mb-1">
              {t('photoHelper1')}
            </p>
            <p className="text-xs text-sadak-muted leading-relaxed mb-4">
              {t('photoHelper2')}
            </p>
            {/* Privacy note — shown when name is hidden or anonymous */}
            {(privAnonymous || !privShowName) && (
              <p className="text-xs text-sadak-muted leading-relaxed mb-4 italic">
                {t('photoHiddenNote')}
              </p>
            )}

            {/* Full name */}
            <Field
              htmlFor="profile-name"
              label={t('fullName')}
              error={profileNameErr}
            >
              <input
                id="profile-name"
                type="text"
                value={profileName}
                onChange={(e) => { setProfileName(e.target.value); setProfileNameErr('') }}
                onBlur={() => saveProfileField({ name: profileName.trim() })}
                className="w-full border border-sadak-border rounded-xl px-4 py-2.5 text-sm text-sadak-text bg-sadak-card
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand transition-all"
                style={{ minHeight: 44 }}
              />
            </Field>

            {/* Display name */}
            <Field
              htmlFor="profile-displayname"
              label={t('displayName')}
              helper={profileDisplayNameErr ? undefined : t('displayNameHelper')}
              error={profileDisplayNameErr}
            >
              <input
                id="profile-displayname"
                type="text"
                value={profileDisplayName}
                onChange={(e) => { setProfileDisplayName(e.target.value); setProfileDisplayNameErr('') }}
                onBlur={() => saveProfileField({ display_name: profileDisplayName.trim() || null })}
                className="w-full border border-[#E4E2DD] rounded-xl px-4 py-2.5 text-sm text-[#111111] bg-white
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] transition-all"
                style={{ minHeight: 44 }}
              />
            </Field>

            {/* Phone — read only */}
            <Field
              htmlFor="profile-phone"
              label={t('phone')}
              helper={t('phoneHelper')}
            >
              <div className="relative">
                <input
                  id="profile-phone"
                  type="tel"
                  value={profilePhone}
                  readOnly
                  className="w-full border border-[#E4E2DD] rounded-xl px-4 py-2.5 pr-10 text-sm text-[#4B5563] bg-[#FAFAF8] cursor-not-allowed"
                  style={{ minHeight: 44 }}
                />
                <Lock
                  size={14}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#4B5563]"
                  strokeWidth={2}
                />
              </div>
            </Field>

            {/* Email */}
            <Field
              htmlFor="profile-email"
              label={`${t('email')} (${t('emailOptional')})`}
              error={emailErr || profileEmailSaveErr}
            >
              <input
                id="profile-email"
                type="email"
                value={profileEmail}
                onChange={(e) => { setProfileEmail(e.target.value); setEmailErr(''); setProfileEmailSaveErr('') }}
                onBlur={handleEmailBlur}
                className={`w-full border rounded-xl px-4 py-2.5 text-sm text-[#111111] bg-white
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] transition-all
                  ${(emailErr || profileEmailSaveErr) ? 'border-[#ef4444]' : 'border-[#E4E2DD]'}`}
                style={{ minHeight: 44 }}
              />
            </Field>
          </Card>

          {/* ════════════════════════════════════════
              SECTION 2 — Privacy
          ════════════════════════════════════════ */}
          <Card
            id="privacy"
            title={t('privacy')}
            lang={lang}
            subtitle={t('privacySub')}
          >
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm font-bold text-sadak-text mb-4">
                {lang === 'ne' ? 'रिपोर्टमा नाम कसरी देखिन्छ' : 'How your name appears on reports'}
              </p>
              <SavedPill visible={privSaved} />
            </div>

            <div role="radiogroup" aria-label="Name appearance" className="mb-6">
              <RadioOption
                id="priv-showname"
                selected={!privAnonymous}
                onClick={() => handleNameAppearance(false)}
                label={t('showName')}
                helper={t('showNameHelper')}
              />
              <RadioOption
                id="priv-anon"
                selected={privAnonymous}
                onClick={() => handleNameAppearance(true)}
                label={t('stayAnon')}
                helper={t('stayAnonHelper')}
              />
            </div>

            <div className="mb-4">
              <p className="text-sm font-bold text-sadak-text mb-3">
                {lang === 'ne' ? 'सार्वजनिक रूपमा देखिने स्थान' : 'Location shown publicly'}
              </p>
              <div role="radiogroup" aria-label="Location privacy" className="mb-2">
                <RadioOption
                  id="priv-exact"
                  selected={!privBlur}
                  onClick={() => handleLocationChoice(true)}
                  label={t('exactLoc')}
                  helper={t('exactLocHelper')}
                />
                {/* TODO: Approximate location blur is NOT implemented server-side.
                    When a user selects this option the preference is saved, but the
                    backend currently returns exact coordinates for all public endpoints.
                    Backend work needed: apply a deterministic per-report offset
                    (seeded by report.id) to lat/lng for public viewers when
                    reporter.privacy_blur_location=true. See:
                    .agents/tasks/privacy-audit.md for full details. */}
                <RadioOption
                  id="priv-blur"
                  selected={privBlur}
                  onClick={() => handleLocationChoice(false)}
                  label={t('approxLoc')}
                  helper={t('approxLocHelper')}
                />
              </div>
            </div>

            {privErr && (
              <p className="text-sm text-red-500 mb-3">{privErr}</p>
            )}

            <div className="border-t border-sadak-border pt-4">
              <Toggle
                id="priv-leaderboard"
                value={privLeaderboard}
                onChange={handleLeaderboard}
                label={t('leaderboard')}
                helper={t('leaderboardHelper')}
              />
            </div>
          </Card>

          {/* ════════════════════════════════════════
              SECTION 3 — Notifications
          ════════════════════════════════════════ */}
          <Card
            id="notifications"
            title={t('notifications')}
            lang={lang}
            subtitle={t('notifSub')}
          >
            <div className="flex items-center justify-between mb-2">
              <span />
              <SavedPill visible={notifSaved} />
            </div>
            <Toggle
              id="notif-status"
              value={notifStatus}
              onChange={handleNotifStatus}
              label={t('statusUpdates')}
              helper={t('statusUpdatesHelper')}
            />
            <div className="mt-4 bg-sadak-tint border border-sadak-border rounded-xl px-4 py-3">
              <p className="text-sm text-sadak-muted leading-relaxed">{t('moreAlerts')}</p>
            </div>
          </Card>

          {/* ════════════════════════════════════════
              SECTION 4 — My data
          ════════════════════════════════════════ */}
          <Card
            id="mydata"
            title={t('mydata')}
            lang={lang}
            subtitle={t('mydataSub')}
          >
            <div className="grid grid-cols-3 gap-3">
              {[
                { key: 'reports', label: t('reports'), value: contrib?.total_reports ?? '—' },
                { key: 'upvotes', label: t('upvotesRcv'), value: contrib?.confirmations_received ?? '—' },
                { key: 'fixed',   label: t('fixed'),   value: contrib?.roads_fixed ?? '—' },
              ].map(({ key, label, value }) => (
                <div
                  key={key}
                  className="bg-sadak-tint border border-sadak-border rounded-xl p-4 text-center"
                >
                  <p className="text-2xl font-extrabold text-sadak-text">{value}</p>
                  <p className="text-xs text-sadak-muted mt-1 font-medium leading-tight">{label}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* ════════════════════════════════════════
              SECTION 5 — Appearance
          ════════════════════════════════════════ */}
          <Card
            id="appearance"
            title={t('appearance')}
            lang={lang}
            subtitle={t('appearanceSub')}
          >
            <div className="mb-4">
              <p className="text-sm font-bold text-sadak-text mb-3">
                {lang === 'ne' ? 'थिम' : 'Theme'}
              </p>
              <div role="radiogroup" aria-label="Theme" className="flex flex-col gap-2">
                {[
                  { key: 'light', labelEn: t('themeLight'), labelNe: t('themeLight'), icon: <Sun size={16} /> },
                  { key: 'dark', labelEn: t('themeDark'), labelNe: t('themeDark'), icon: <Moon size={16} /> },
                  { key: 'system', labelEn: t('themeSystem'), labelNe: t('themeSystem'), icon: <Monitor size={16} /> },
                ].map(({ key, labelEn, icon }) => {
                  const sel = theme === key
                  return (
                    <button
                      key={key}
                      role="radio"
                      aria-checked={sel}
                      onClick={() => setTheme(key)}
                      className={`flex items-center gap-3 py-3 px-4 rounded-xl border-2 text-sm font-semibold transition-all
                        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand
                        ${sel
                          ? 'border-sadak-brand bg-sadak-tint text-sadak-brand'
                          : 'border-sadak-border bg-sadak-card text-sadak-text hover:border-sadak-brand/40'
                        }`}
                      style={{ minHeight: 44 }}
                    >
                      {icon}
                      <span>{labelEn}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </Card>

          {/* ════════════════════════════════════════
              SECTION 6 — Account
          ════════════════════════════════════════ */}
          <Card
            id="account"
            title={t('account')}
            lang={lang}
            subtitle={t('accountSub')}
          >
            {/* Language */}
            <div className="mb-5">
              <p className="text-sm font-bold text-sadak-text mb-3">
                {lang === 'ne' ? 'भाषा' : 'Language'}
              </p>
              <div role="radiogroup" aria-label="Language" className="flex gap-2">
                {[
                  { code: 'en', label: 'English' },
                  { code: 'ne', label: 'नेपाली' },
                ].map(({ code, label }) => {
                  const sel = acctLang === code
                  return (
                    <button
                      key={code}
                      role="radio"
                      aria-checked={sel}
                      onClick={() => handleLangChange(code)}
                      className={`flex-1 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all
                        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand
                        ${sel
                          ? 'bg-sadak-tint border-sadak-brand text-sadak-brand'
                          : 'bg-sadak-card border-sadak-border text-sadak-muted hover:border-sadak-brand/40'
                        }`}
                      style={{ minHeight: 44 }}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
              <div className="flex justify-end mt-2">
                <SavedPill visible={acctSaved} />
              </div>
            </div>

            {/* Change password */}
            {hasPassword && (
              <div className="border-t border-sadak-border pt-4 mb-4">
                <button
                  onClick={() => { setShowPwdForm((s) => !s); setPwdErr('') }}
                  className="w-full flex items-center justify-between text-sm font-semibold text-sadak-text
                    hover:text-sadak-brand transition-colors min-h-[44px]
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand rounded-lg px-1"
                >
                  <span className="flex items-center gap-2">
                    {t('changePassword')}
                    {pwdSaved && <SavedPill visible={pwdSaved} />}
                  </span>
                  <ChevronRight size={16} className="text-sadak-muted" />
                </button>

                {showPwdForm && (
                  <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3">
                    <div>
                      <label htmlFor="pwd-current" className="block text-sm font-semibold text-sadak-text mb-1">
                        {t('currentPwd')}
                      </label>
                      <input
                        id="pwd-current"
                        type="password"
                        value={pwdCurrent}
                        onChange={(e) => { setPwdCurrent(e.target.value); setPwdErr('') }}
                        className="w-full border border-sadak-border bg-sadak-card text-sadak-text rounded-xl px-4 py-2.5 text-sm
                          focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand transition-all"
                        style={{ minHeight: 44 }}
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="pwd-new" className="block text-sm font-semibold text-sadak-text mb-1">
                        {t('newPwd')}
                      </label>
                      <input
                        id="pwd-new"
                        type="password"
                        value={pwdNew}
                        onChange={(e) => { setPwdNew(e.target.value); setPwdErr('') }}
                        className="w-full border border-sadak-border bg-sadak-card text-sadak-text rounded-xl px-4 py-2.5 text-sm
                          focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand transition-all"
                        style={{ minHeight: 44 }}
                        minLength={8}
                        required
                      />
                      <p className="text-xs text-sadak-muted mt-1">{t('pwdMin8')}</p>
                    </div>
                    <div>
                      <label htmlFor="pwd-confirm" className="block text-sm font-semibold text-sadak-text mb-1">
                        {t('confirmPwd')}
                      </label>
                      <input
                        id="pwd-confirm"
                        type="password"
                        value={pwdConfirm}
                        onChange={(e) => { setPwdConfirm(e.target.value); setPwdErr('') }}
                        className="w-full border border-sadak-border bg-sadak-card text-sadak-text rounded-xl px-4 py-2.5 text-sm
                          focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand transition-all"
                        style={{ minHeight: 44 }}
                        required
                      />
                    </div>
                    {pwdErr && (
                      <p className="text-sm text-red-500">{pwdErr}</p>
                    )}
                    <div className="flex gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={pwdSaving || !pwdCurrent || !pwdNew || !pwdConfirm}
                        className="flex-1 bg-sadak-brand hover:opacity-85 disabled:opacity-50 text-white font-semibold
                          py-2.5 rounded-xl text-sm transition-opacity min-h-[44px]"
                      >
                        {pwdSaving ? t('saving') : t('updatePassword')}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowPwdForm(false); setPwdErr('') }}
                        className="flex-1 border border-sadak-border text-sadak-muted font-semibold
                          py-2.5 rounded-xl text-sm hover:bg-sadak-tint transition-colors min-h-[44px]"
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Log out */}
            <div className={hasPassword ? '' : 'border-t border-sadak-border pt-4'}>
              <button
                onClick={handleLogout}
                className="w-full border border-sadak-border text-sadak-brand bg-sadak-tint font-semibold
                  py-3 rounded-xl text-sm hover:bg-sadak-tint-2 transition-colors min-h-[44px]
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand"
              >
                {t('logOut')}
              </button>
            </div>
          </Card>

          {/* ════════════════════════════════════════
              DELETE ACCOUNT — separate card, NOT in sidebar nav
          ════════════════════════════════════════ */}
          <div
            id="delete"
            className="bg-sadak-card rounded-2xl border border-red-300 dark:border-red-900 shadow-sm overflow-hidden mb-4 scroll-mt-20"
          >
            <div className="px-6 py-5">
              <p className="font-bold text-red-700 text-base mb-2">{t('deleteAccount')}</p>
              <p className="text-sm text-sadak-muted leading-relaxed mb-5">{t('deleteDesc')}</p>
              <button
                onClick={() => setDelModal(true)}
                className="border border-red-700 text-red-700 bg-sadak-card hover:bg-red-50 dark:hover:bg-red-950
                  font-semibold text-sm px-5 py-2.5 rounded-xl transition-colors min-h-[44px]
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                {t('deleteBtn')}
              </button>
            </div>
          </div>

          {/* ════════════════════════════════════════
              SECTION 7 — About
          ════════════════════════════════════════ */}
          <Card
            id="about"
            title={t('about')}
            lang={lang}
            subtitle={t('aboutSub')}
          >
            <div className="divide-y divide-sadak-border">
              <Link
                to="/privacy"
                className="flex items-center justify-between py-3.5 text-sm text-sadak-text hover:text-sadak-brand transition-colors min-h-[44px]
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand rounded-lg"
              >
                <span className="font-medium">{t('privacyPolicy')}</span>
                <ChevronRight size={16} className="text-sadak-muted shrink-0" />
              </Link>

              <Link
                to="/terms"
                className="flex items-center justify-between py-3.5 text-sm text-sadak-text hover:text-sadak-brand transition-colors min-h-[44px]
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand rounded-lg"
              >
                <span className="font-medium">{t('termsOfUse')}</span>
                <ChevronRight size={16} className="text-sadak-muted shrink-0" />
              </Link>

              {/* Contact us — only shown when VITE_CONTACT_EMAIL is set in the environment */}
              {import.meta.env.VITE_CONTACT_EMAIL && (
                <a
                  href={`mailto:${import.meta.env.VITE_CONTACT_EMAIL}`}
                  className="flex items-center justify-between py-3.5 text-sm text-sadak-text hover:text-sadak-brand transition-colors min-h-[44px]
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand rounded-lg"
                >
                  <span className="font-medium">{t('contactUs')}</span>
                  <ChevronRight size={16} className="text-sadak-muted shrink-0" />
                </a>
              )}

              <div className="flex items-center justify-between py-3.5 min-h-[44px]">
                <span className="text-sm font-medium text-sadak-text">{t('appVersion')}</span>
                <span className="text-sm text-sadak-muted">{APP_VERSION}</span>
              </div>
            </div>

            <p className="mt-5 text-xs text-sadak-muted leading-relaxed border-t border-sadak-border pt-4">
              {t('footerNote')}
            </p>
          </Card>

        </main>
      </div>
    </div>
  )
}
