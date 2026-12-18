import { useState, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { login as loginApi } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import AppLogo from '../components/AppLogo'
import GoogleSignIn from '../components/GoogleSignIn'

// ── helpers ──────────────────────────────────────────────────────────────────

function isSameOriginPath(str) {
  if (!str || typeof str !== 'string') return false
  return str.startsWith('/') && !str.startsWith('//')
}

function getRedirectTarget(location) {
  const fromState = location.state?.from?.pathname
  if (isSameOriginPath(fromState)) return fromState
  const params = new URLSearchParams(location.search)
  const next = params.get('next')
  if (isSameOriginPath(next)) return next
  return '/map'
}

function mapServerError(err) {
  if (!err.response) return 'Something went wrong. Please check your connection and try again.'
  const { status } = err.response
  if (status === 401) return 'Incorrect phone number or password.'
  if (status === 429) return 'Too many attempts. Please try again later.'
  return 'Something went wrong. Please try again.'
}

// ── language toggle ───────────────────────────────────────────────────────────
// Two visual variants:
//   'light' — used on the mobile header and right panel (dark text, #E4E2DD border)
//   'dark'  — used on the desktop dark left panel (#E5E5E5 text, rgba white border)

function LangToggle({ variant = 'light' }) {
  const { lang, setLang } = useSettings()
  const toggle = () => {
    const next = lang === 'en' ? 'ne' : 'en'
    setLang(next)
  }

  const baseClass =
    'inline-flex items-center text-xs font-medium rounded-full px-3 py-1.5 transition-colors min-h-[36px] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2'

  const variantClass =
    variant === 'dark'
      ? 'border text-[#E5E5E5] hover:text-white hover:border-white/60 focus-visible:ring-white'
      : 'border border-[#E4E2DD] text-[#4B5563] hover:border-[#C2410C] hover:text-[#C2410C] focus-visible:ring-[#C2410C]'

  // border color is set via inline style for the dark variant so rgba works
  const style =
    variant === 'dark' ? { borderColor: 'rgba(255,255,255,0.35)' } : undefined

  const accent = variant === 'dark' ? 'text-[#E8590C]' : 'text-[#E8590C]'

  return (
    <button
      type="button"
      onClick={toggle}
      style={style}
      className={`${baseClass} ${variantClass}`}
    >
      {lang === 'en' ? (
        <span>EN <span className={accent}>|</span> <span className="font-['Mukta']">नेपाली</span></span>
      ) : (
        <span><span className="font-['Mukta']">नेपाली</span> <span className={accent}>|</span> EN</span>
      )}
    </button>
  )
}

// ── main component ────────────────────────────────────────────────────────────

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { lang } = useSettings()

  const [form, setForm] = useState({ phone: '', password: '' })
  // touched tracks which fields have been blurred — errors only show after blur or submit
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const phoneRef = useRef(null)
  const passwordRef = useRef(null)

  // ── validation ──────────────────────────────────────────────────────────────

  function validatePhone(value) {
    const digits = value.trim().replace(/\D/g, '')
    if (!/^(97|98)\d{8}$/.test(digits))
      return 'Enter a valid Nepal mobile number (97/98XXXXXXXX)'
    return ''
  }

  function validatePassword(value) {
    if (!value) return 'Password is required.'
    return ''
  }

  function validateAll() {
    return {
      phone: validatePhone(form.phone),
      password: validatePassword(form.password),
    }
  }

  // ── handlers ────────────────────────────────────────────────────────────────

  const handleChange = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }))
    // Clear the error live once the field has been touched
    if (touched[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }))
    }
    setServerError('')
  }

  const handleBlur = (field) => () => {
    setTouched((prev) => ({ ...prev, [field]: true }))
    const msg = field === 'phone' ? validatePhone(form.phone) : validatePassword(form.password)
    if (msg) {
      setErrors((prev) => ({ ...prev, [field]: msg }))
      setAnnouncement(msg)
    } else {
      setErrors((prev) => ({ ...prev, [field]: '' }))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setServerError('')

    const errs = validateAll()
    const hasErrors = errs.phone || errs.password
    if (hasErrors) {
      // Mark all fields as touched so errors show
      setTouched({ phone: true, password: true })
      setErrors(errs)
      const msgs = [errs.phone, errs.password].filter(Boolean).join(' ')
      setAnnouncement(msgs)
      if (errs.phone) phoneRef.current?.focus()
      else if (errs.password) passwordRef.current?.focus()
      return
    }

    setLoading(true)
    try {
      const phone = '+977' + form.phone.trim().replace(/\D/g, '')
      const res = await loginApi(phone, form.password)
      login(res.data.access_token, res.data.user)
      navigate(getRedirectTarget(location), { replace: true })
    } catch (err) {
      const msg = mapServerError(err)
      setServerError(msg)
      setAnnouncement(msg)
    } finally {
      setLoading(false)
    }
  }

  // ── shared input classes ────────────────────────────────────────────────────

  const inputBase =
    'w-full text-sm text-sadak-ink bg-white outline-none focus:ring-2 focus:ring-sadak-brand focus:ring-offset-1 transition-shadow'

  return (
    <div className="min-h-screen bg-sadak-bg font-['Plus_Jakarta_Sans'] flex flex-col">

      {/* Screen-reader live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* Mobile lang toggle */}
      <div className="lg:hidden flex justify-end px-4 pt-4">
        <LangToggle variant="light" />
      </div>

      <div className="flex flex-1 flex-col lg:flex-row">

        {/* Left panel — desktop only */}
        <div className="hidden lg:flex lg:w-1/2 bg-sadak-ink flex-col justify-between p-12 relative">
          <AppLogo variant="dark" size="md" />

          <div className="flex flex-col gap-4">
            <h2 className="text-4xl font-extrabold text-white leading-snug">
              Report it.{' '}
              <span className="block">Track it.</span>
              <span className="block text-sadak-brand">See it fixed.</span>
            </h2>
            <p className="font-['Mukta'] text-white/60 text-lg leading-relaxed">
              सडकको समस्या रिपोर्ट गर्नुहोस्, समाधान हेर्नुहोस् ।
            </p>
          </div>

          {/* fix 2: footer text at #A3A3A3 — contrast 4.6:1 on #111111 */}
          <p className="text-xs" style={{ color: '#A3A3A3' }}>
            Nepal's civic road-reporting platform
          </p>

          {/* fix 1: dark-panel lang toggle */}
          <div className="absolute top-6 right-6">
            <LangToggle variant="dark" />
          </div>
        </div>

        {/* Right panel — form */}
        <div className="flex flex-1 lg:w-1/2 items-center justify-center px-4 py-10 lg:py-16">
          <div className="w-full max-w-[440px]">

            {/* Mobile logo */}
            <div className="lg:hidden flex justify-center mb-8">
              <AppLogo variant="light" size="md" />
            </div>

            <div className="bg-white rounded-2xl border border-sadak-border shadow-sm p-8">
              <div className="mb-7">
                <h1 className="text-2xl font-extrabold text-sadak-ink">Welcome back</h1>
                {/* fix 3: updated subtitle wording */}
                <p className="text-sadak-muted text-sm mt-1">
                  Log in to report issues and follow their progress.
                </p>
                {/* Nepali: लगिन गरेर समस्या रिपोर्ट गर्नुहोस् र प्रगति हेर्नुहोस् ।
                    Hidden from layout but kept as a comment for the i18n TODO */}
              </div>

              {/* TODO: Google sign-in button will go here */}
              {/* TODO: "or use your phone number" divider will go here */}

              {/* Server error */}
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl mb-5"
                >
                  <span className="shrink-0 mt-0.5">⚠</span>
                  <span className="leading-relaxed">{serverError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-5">

                {/* Phone */}
                <div>
                  <label
                    htmlFor="login-phone"
                    className="block text-sm font-semibold text-sadak-ink mb-1.5"
                  >
                    Phone number
                  </label>
                  <div
                    className={`flex rounded-xl border overflow-hidden transition-shadow ${
                      errors.phone
                        ? 'border-red-400'
                        : 'border-sadak-border focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
                    }`}
                  >
                    <span className="inline-flex items-center px-3 text-sm text-sadak-muted bg-sadak-brand-tint border-r border-sadak-border shrink-0 select-none whitespace-nowrap">
                      +977
                    </span>
                    <input
                      ref={phoneRef}
                      id="login-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      autoComplete="tel"
                      placeholder="98XXXXXXXX"
                      value={form.phone}
                      onChange={handleChange('phone')}
                      onBlur={handleBlur('phone')}
                      aria-invalid={!!errors.phone}
                      aria-describedby={errors.phone ? 'login-phone-error' : undefined}
                      className={`${inputBase} px-3 py-3 rounded-r-xl min-h-[44px]`}
                    />
                  </div>
                  {errors.phone && (
                    <p
                      id="login-phone-error"
                      role="alert"
                      className="text-red-600 text-xs mt-1.5 flex items-center gap-1"
                    >
                      <span>⚠</span> {errors.phone}
                    </p>
                  )}
                </div>

                {/* Password */}
                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-semibold text-sadak-ink mb-1.5"
                  >
                    Password
                  </label>
                  <div
                    className={`flex rounded-xl border overflow-hidden transition-shadow ${
                      errors.password
                        ? 'border-red-400'
                        : 'border-sadak-border focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
                    }`}
                  >
                    <input
                      ref={passwordRef}
                      id="login-password"
                      type={showPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={form.password}
                      onChange={handleChange('password')}
                      onBlur={handleBlur('password')}
                      aria-invalid={!!errors.password}
                      aria-describedby={errors.password ? 'login-password-error' : undefined}
                      className={`${inputBase} px-3 py-3 flex-1 min-h-[44px]`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="px-3 text-sadak-muted hover:text-sadak-ink bg-white border-l border-sadak-border shrink-0 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand"
                    >
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {errors.password && (
                    <p
                      id="login-password-error"
                      role="alert"
                      className="text-red-600 text-xs mt-1.5 flex items-center gap-1"
                    >
                      <span>⚠</span> {errors.password}
                    </p>
                  )}
                </div>

                {/* TODO: Forgot password link will go here */}
                {/* TODO: OTP flow will go here */}

                {/* Submit */}
                <button
                  type="submit"
                  disabled={loading}
                  style={{ minHeight: '54px' }}
                  className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <>
                      <svg
                        className="animate-spin h-4 w-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Logging in…
                    </>
                  ) : (
                    'Log in'
                  )}
                </button>
              </form>

              <GoogleSignIn
                lang={lang}
                onSuccess={(data) => {
                  login(data.access_token, data.user)
                  navigate(getRedirectTarget(location), { replace: true })
                }}
              />

              <p className="text-sm text-sadak-muted text-center mt-6">
                New to Tole Sathi?{' '}
                <Link to="/signup" className="font-semibold text-sadak-brand hover:underline">
                  Create account
                </Link>
              </p>
            </div>

            <p className="text-center text-xs text-sadak-muted mt-5">
              <Link to="/" className="hover:text-sadak-brand transition-colors">
                ← Back to home
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
