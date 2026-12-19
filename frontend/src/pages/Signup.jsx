import { useState, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { register as registerApi } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import GoogleSignIn from '../components/GoogleSignIn'
import AuthShell from '../components/AuthShell'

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
  const { status, data } = err.response
  if (status === 400) {
    const detail = typeof data?.detail === 'string' ? data.detail.toLowerCase() : ''
    if (detail.includes('already exists') || detail.includes('already registered')) {
      return 'An account with this phone number already exists.'
    }
  }
  if (status === 429) return 'Too many attempts. Please try again later.'
  return 'Something went wrong. Please try again.'
}

// ── main component ────────────────────────────────────────────────────────────

export default function Signup() {
  const { isLoggedIn, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { lang } = useSettings()

  const [form, setForm] = useState({ name: '', phone: '', password: '' })
  const [agreed, setAgreed] = useState(false)
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const nameRef = useRef(null)
  const phoneRef = useRef(null)
  const passwordRef = useRef(null)
  const checkboxRef = useRef(null)

  // ── field validators ────────────────────────────────────────────────────────

  function validateName(v) {
    if (v.trim().length < 2) return 'Please enter your full name (at least 2 characters).'
    return ''
  }
  function validatePhone(v) {
    const digits = v.trim().replace(/\D/g, '')
    if (!/^(97|98)\d{8}$/.test(digits))
      return 'Enter a valid Nepal mobile number (97/98XXXXXXXX).'
    return ''
  }
  function validatePassword(v) {
    if (v.length < 8) return 'Password must be at least 8 characters.'
    return ''
  }
  function validateCheckbox() {
    if (!agreed) return 'You must agree to continue.'
    return ''
  }

  function validateAll() {
    return {
      name: validateName(form.name),
      phone: validatePhone(form.phone),
      password: validatePassword(form.password),
      agreed: validateCheckbox(),
    }
  }

  // derived: is the whole form currently valid?
  const isFormValid =
    !validateName(form.name) &&
    !validatePhone(form.phone) &&
    !validatePassword(form.password) &&
    agreed

  // ── handlers ────────────────────────────────────────────────────────────────

  const handleChange = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }))
    if (touched[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }))
    }
    setServerError('')
  }

  const handleBlur = (field) => () => {
    setTouched((prev) => ({ ...prev, [field]: true }))
    const validators = { name: validateName, phone: validatePhone, password: validatePassword }
    const msg = validators[field](form[field])
    if (msg) {
      setErrors((prev) => ({ ...prev, [field]: msg }))
      setAnnouncement(msg)
    } else {
      setErrors((prev) => ({ ...prev, [field]: '' }))
    }
  }

  const handleAgreeChange = (e) => {
    setAgreed(e.target.checked)
    setErrors((prev) => ({ ...prev, agreed: '' }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setServerError('')

    const errs = validateAll()
    const hasErrors = Object.values(errs).some(Boolean)
    if (hasErrors) {
      setTouched({ name: true, phone: true, password: true, agreed: true })
      setErrors(errs)
      const msgs = Object.values(errs).filter(Boolean).join(' ')
      setAnnouncement(msgs)
      // Focus first invalid field
      if (errs.name) nameRef.current?.focus()
      else if (errs.phone) phoneRef.current?.focus()
      else if (errs.password) passwordRef.current?.focus()
      else if (errs.agreed) checkboxRef.current?.focus()
      return
    }

    setLoading(true)
    try {
      const phone = '+977' + form.phone.trim().replace(/\D/g, '')
      const res = await registerApi({
        name: form.name.trim(),
        phone,
        password: form.password,
      })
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
    <AuthShell>

      {/* Screen-reader live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">Create account</h1>
      <p className="text-sadak-muted text-[15px] mt-1 mb-5">Report problems in your tole and watch them get fixed.</p>

      <GoogleSignIn
        lang={lang}
        onSuccess={(data) => {
          login(data.access_token, data.user)
          navigate(getRedirectTarget(location), { replace: true })
        }}
      />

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

        {/* Full Name */}
        <div>
          <label
            htmlFor="signup-name"
            className="block text-sm font-semibold text-sadak-ink mb-1.5"
          >
            Full Name
          </label>
          <input
            ref={nameRef}
            id="signup-name"
            type="text"
            autoComplete="name"
            placeholder="e.g. Sita Sharma"
            value={form.name}
            onChange={handleChange('name')}
            onBlur={handleBlur('name')}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'signup-name-error' : undefined}
            className={`${inputBase} px-3 py-3 rounded-xl border min-h-[44px] ${
              errors.name ? 'border-red-400' : 'border-[#918C82] dark:border-[#78716C]'
            }`}
          />
          {errors.name && (
            <p
              id="signup-name-error"
              role="alert"
              className="text-red-600 text-xs mt-1.5 flex items-center gap-1"
            >
              <span>⚠</span> {errors.name}
            </p>
          )}
        </div>

        {/* Phone */}
        <div>
          <label
            htmlFor="signup-phone"
            className="block text-sm font-semibold text-sadak-ink mb-1.5"
          >
            Phone Number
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
              id="signup-phone"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              autoComplete="tel"
              placeholder="98XXXXXXXX"
              value={form.phone}
              onChange={handleChange('phone')}
              onBlur={handleBlur('phone')}
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? 'signup-phone-error' : undefined}
              className={`${inputBase} px-3 py-3 rounded-r-xl min-h-[44px]`}
            />
          </div>
          {errors.phone && (
            <p
              id="signup-phone-error"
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
            htmlFor="signup-password"
            className="block text-sm font-semibold text-sadak-ink mb-1.5"
          >
            Password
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
              id="signup-password"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Min. 8 characters"
              value={form.password}
              onChange={handleChange('password')}
              onBlur={handleBlur('password')}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'signup-password-error' : undefined}
              className={`${inputBase} px-3 py-3 flex-1 min-h-[44px]`}
            />
            <button
              type="button"
              onClick={() => setShowPw((s) => !s)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              className="px-3 text-sadak-muted hover:text-sadak-ink bg-white border-l border-sadak-border shrink-0 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {errors.password && (
            <p
              id="signup-password-error"
              role="alert"
              className="text-red-600 text-xs mt-1.5 flex items-center gap-1"
            >
              <span>⚠</span> {errors.password}
            </p>
          )}
        </div>

        {/* Terms checkbox */}
        <div>
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              ref={checkboxRef}
              type="checkbox"
              checked={agreed}
              onChange={handleAgreeChange}
              aria-describedby={errors.agreed ? 'signup-agreed-error' : undefined}
              className="mt-1 w-4 h-4 rounded border-sadak-border accent-sadak-brand cursor-pointer"
            />
            <span className="text-sm text-sadak-muted leading-snug">
              I agree to the{' '}
              <Link to="/terms" className="text-sadak-brand dark:text-[#FB923C] font-medium hover:underline">
                Terms
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="text-sadak-brand dark:text-[#FB923C] font-medium hover:underline">
                Privacy policy
              </Link>
            </span>
          </label>
          {errors.agreed && (
            <p
              id="signup-agreed-error"
              role="alert"
              className="text-red-600 text-xs mt-1.5 flex items-center gap-1"
            >
              <span>⚠</span> {errors.agreed}
            </p>
          )}
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={loading || !isFormValid}
          style={{ minHeight: '54px' }}
          className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark focus:outline-none focus:ring-2 focus:ring-sadak-brand focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <svg
                className="animate-spin h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v8H4z"
                />
              </svg>
              Creating account…
            </>
          ) : (
            'Create account'
          )}
        </button>
      </form>

      {/* Log-in link */}
      <p className="text-sm text-sadak-muted text-center mt-6">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline"
        >
          Log in
        </Link>
      </p>

    </AuthShell>
  )
}
