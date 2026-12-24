import { useState, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { login as loginApi } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import GoogleSignIn from '../components/GoogleSignIn'
import AuthShell from '../components/AuthShell'
import { AUTH_TEXT } from '../i18n/auth'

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

function mapServerError(err, errorText, lang) {
  if (!err.response) return errorText.errConnection
  const { status, data } = err.response
  if (status === 401) return errorText.errLogin
  if (status === 429) {
    if (lang === 'ne') {
      const detail = typeof data?.detail === 'string' ? data.detail : ''
      return detail.toLowerCase().includes('seconds') ? errorText.errWait : errorText.errTooMany
    }
    return typeof data?.detail === 'string' && data.detail ? data.detail : errorText.errTooMany
  }
  return errorText.errGeneric
}

// ── main component ────────────────────────────────────────────────────────────

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { lang } = useSettings()
  const t = (AUTH_TEXT[lang] ?? AUTH_TEXT.en).login
  const errorText = (AUTH_TEXT[lang] ?? AUTH_TEXT.en).errors

  const [form, setForm] = useState({ phone: '', password: '' })
  // touched tracks which fields have been blurred — errors only show after blur or submit
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [googleStep, setGoogleStep] = useState('button')

  const phoneRef = useRef(null)
  const passwordRef = useRef(null)

  // ── validation ──────────────────────────────────────────────────────────────

  function validatePhone(value) {
    const digits = value.trim().replace(/\D/g, '')
    if (!/^(97|98)\d{8}$/.test(digits))
      return errorText.errPhone
    return ''
  }

  function validatePassword(value) {
    if (!value) return errorText.errPasswordRequired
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
      const msg = mapServerError(err, errorText, lang)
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
    <AuthShell>

      {/* Screen-reader live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <div className={googleStep === 'phone' || googleStep === 'code' ? 'hidden' : ''}>
        <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">{t.title}</h1>
        <p className="text-sadak-muted text-[15px] mt-1 mb-5">{t.subtitle}</p>
      </div>

      <GoogleSignIn
        lang={lang}
        onStepChange={setGoogleStep}
        onSuccess={(data) => {
          login(data.access_token, data.user)
          navigate(getRedirectTarget(location), { replace: true })
        }}
      />

      <div className={googleStep === 'phone' || googleStep === 'code' ? 'hidden' : ''}>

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
              {t.phoneLabel}
            </label>
            <div
              className={`flex rounded-xl border overflow-hidden transition-shadow ${
                errors.phone
                  ? 'border-red-400'
                  : 'border-[#918C82] dark:border-[#78716C] focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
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
              {t.passwordLabel}
            </label>
            <div
              className={`flex rounded-xl border overflow-hidden transition-shadow ${
                errors.password
                  ? 'border-red-400'
                  : 'border-[#918C82] dark:border-[#78716C] focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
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
                aria-label={showPw ? t.hidePassword : t.showPassword}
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
            <div className="flex justify-end mt-1.5">
              <Link
                to="/forgot-password"
                className="text-xs font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline inline-flex items-center min-h-[44px]"
              >
                {t.forgotPassword}
              </Link>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            style={{ minHeight: '54px' }}
            className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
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
                {t.submitting}
              </>
            ) : (
              t.submit
            )}
          </button>
        </form>

        <p className="text-sm text-sadak-muted text-center mt-6">
          {t.newHere}{' '}
          <Link to="/signup" className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline">
            {t.createLink}
          </Link>
        </p>

      </div>

    </AuthShell>
  )
}
