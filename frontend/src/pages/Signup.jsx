import { useState, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { register as registerApi, getAuthConfig, sendOtp } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import GoogleSignIn from '../components/GoogleSignIn'
import AuthShell from '../components/AuthShell'
import PhoneCodeStep from '../components/PhoneCodeStep'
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

const RESEND_COOLDOWN = 60 // seconds

function mapServerError(err, errorText, lang) {
  if (!err.response) return errorText.errConnection
  const { status, data } = err.response
  if (status === 400) {
    const detail = typeof data?.detail === 'string' ? data.detail.toLowerCase() : ''
    if (detail.includes('already exists') || detail.includes('already registered')) {
      return errorText.errExists
    }
  }
  if (status === 429) {
    if (lang === 'ne') {
      const detail = typeof data?.detail === 'string' ? data.detail : ''
      return detail.toLowerCase().includes('seconds') ? errorText.errWait : errorText.errTooMany
    }
    return typeof data?.detail === 'string' && data.detail ? data.detail : errorText.errTooMany
  }
  return errorText.errGeneric
}

// Map /otp/send errors to messages shown on the signup form.
function mapSendError(err, errorText, lang) {
  if (!err?.response) return errorText.errConnection
  const { status, data } = err.response
  const detail = typeof data?.detail === 'string' ? data.detail : ''
  if (status === 400) {
    if (lang === 'ne') {
      if (detail.toLowerCase().includes('already exists') || detail.toLowerCase().includes('already registered')) {
        return errorText.errExists
      }
      return errorText.errGeneric
    }
    return detail || errorText.errExists
  }
  if (status === 429) {
    if (lang === 'ne') {
      return detail.toLowerCase().includes('seconds') ? errorText.errWait : errorText.errTooMany
    }
    return detail || errorText.errTooMany
  }
  if (status === 502) {
    return lang === 'ne' ? errorText.errSms : (detail || errorText.errSms)
  }
  if (lang === 'ne') return errorText.errGeneric
  return detail || errorText.errGeneric
}

// ── main component ────────────────────────────────────────────────────────────

export default function Signup() {
  const { isLoggedIn, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { lang } = useSettings()
  const t = (AUTH_TEXT[lang] ?? AUTH_TEXT.en).signup
  const errorText = (AUTH_TEXT[lang] ?? AUTH_TEXT.en).errors

  // 'form' | 'code' — which panel is showing
  const [signupStep, setSignupStep] = useState('form')

  const [form, setForm] = useState({ name: '', phone: '', password: '' })
  const [agreed, setAgreed] = useState(false)
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [googleStep, setGoogleStep] = useState('button')

  // Cooldown remaining when we open the code step (so PhoneCodeStep timer
  // starts at the right value instead of always 60).
  const [codeCooldown, setCodeCooldown] = useState(RESEND_COOLDOWN)
  // Timestamp of the last successful /send so we can skip re-sending.
  const lastSentAtRef = useRef(null)

  const nameRef = useRef(null)
  const phoneRef = useRef(null)
  const passwordRef = useRef(null)
  const checkboxRef = useRef(null)

  // ── field validators ────────────────────────────────────────────────────────

  function validateName(v) {
    if (v.trim().length < 2) return errorText.errName
    return ''
  }
  function validatePhone(v) {
    const digits = v.trim().replace(/\D/g, '')
    if (!/^(97|98)\d{8}$/.test(digits))
      return errorText.errPhone
    return ''
  }
  function validatePassword(v) {
    if (!v) return errorText.errPasswordRequired
    if (v.length < 8) return errorText.errPasswordShort
    return ''
  }
  function validateCheckbox() {
    if (!agreed) return errorText.errAgree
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
      if (errs.name) nameRef.current?.focus()
      else if (errs.phone) phoneRef.current?.focus()
      else if (errs.password) passwordRef.current?.focus()
      else if (errs.agreed) checkboxRef.current?.focus()
      return
    }

    setLoading(true)
    try {
      // 1. Check whether phone OTP is required.
      let requireOtp = false
      try {
        const cfg = await getAuthConfig()
        requireOtp = !!cfg.data?.require_phone_otp
      } catch {
        // If config fails we fall through to direct register.
        requireOtp = false
      }

      const normalizedPhone = form.phone.trim().replace(/\D/g, '')
      const fullPhone = '+977' + normalizedPhone

      if (!requireOtp) {
        // Switch off — register directly.
        const res = await registerApi({
          name: form.name.trim(),
          phone: fullPhone,
          password: form.password,
        })
        login(res.data.access_token, res.data.user)
        navigate(getRedirectTarget(location), { replace: true })
        return
      }

      // Switch on — send OTP (or skip if one was sent < 60s ago for this phone).
      const now = Date.now()
      const lastSent = lastSentAtRef.current
      const elapsed = lastSent ? Math.floor((now - lastSent.ts) / 1000) : RESEND_COOLDOWN + 1
      const remaining = RESEND_COOLDOWN - elapsed

      if (remaining > 0 && lastSent?.phone === normalizedPhone) {
        // A code was already sent recently for this phone — go straight to code step.
        setCodeCooldown(remaining)
        setSignupStep('code')
        return
      }

      // Send fresh code.
      await sendOtp(fullPhone, 'signup')
      lastSentAtRef.current = { ts: Date.now(), phone: normalizedPhone }
      setCodeCooldown(RESEND_COOLDOWN)
      setSignupStep('code')
    } catch (err) {
      const msg = mapSendError(err, errorText, lang)
      setServerError(msg)
      setAnnouncement(msg)
    } finally {
      setLoading(false)
    }
  }

  // Called by PhoneCodeStep once /check succeeds and we have an otp_token.
  const handleVerified = async (otp_token) => {
    setLoading(true)
    setServerError('')
    try {
      const normalizedPhone = form.phone.trim().replace(/\D/g, '')
      const fullPhone = '+977' + normalizedPhone
      const res = await registerApi({
        name: form.name.trim(),
        phone: fullPhone,
        password: form.password,
        otp_token,
      })
      login(res.data.access_token, res.data.user)
      navigate(getRedirectTarget(location), { replace: true })
    } catch (err) {
      // If register itself rejects the token, go back to form with a message.
      if (err?.response?.status === 400) {
        const detail =
          typeof err.response.data?.detail === 'string'
            ? err.response.data.detail
            : ''
        const detailLower = detail.toLowerCase()
        const isExistsErr = detailLower.includes('already registered') || detailLower.includes('already exists')
        const isVerifyErr = detailLower.includes('verification')
        let msg
        if (lang === 'ne') {
          if (isExistsErr) msg = errorText.errExists
          else if (isVerifyErr) msg = errorText.errVerify
          else msg = errorText.errGeneric
        } else {
          msg = detail || errorText.errVerify
        }
        setSignupStep('form')
        setServerError(msg)
        setAnnouncement(msg)
      } else {
        const msg = mapServerError(err, errorText, lang)
        setSignupStep('form')
        setServerError(msg)
        setAnnouncement(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  // ── shared input classes ────────────────────────────────────────────────────

  const inputBase =
    'w-full text-sm text-sadak-ink bg-white outline-none focus:ring-2 focus:ring-sadak-brand focus:ring-offset-1 transition-shadow'

  // Whether to hide the form heading/form (Google phone step OR our own code step)
  const hideFormArea = googleStep === 'phone' || googleStep === 'code' || signupStep === 'code'

  return (
    <AuthShell>

      {/* Screen-reader live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* ── Code verification step ── */}
      {signupStep === 'code' && (
        <PhoneCodeStep
          phone={form.phone.trim().replace(/\D/g, '')}
          lang={lang}
          initialCooldown={codeCooldown}
          onVerified={handleVerified}
          onChangePhone={() => {
            setSignupStep('form')
            setServerError('')
          }}
        />
      )}

      {/* ── Google sign-in (always mounted so its button survives re-renders) ── */}
      <div className={signupStep === 'code' ? 'hidden' : ''}>
        <div className={hideFormArea ? 'hidden' : ''}>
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

        <div className={hideFormArea ? 'hidden' : ''}>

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
                {t.nameLabel}
              </label>
              <input
                ref={nameRef}
                id="signup-name"
                type="text"
                autoComplete="name"
                placeholder={t.namePlaceholder}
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
                  id="signup-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t.passwordPlaceholder}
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
                  aria-label={showPw ? t.hidePassword : t.showPassword}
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
                  {t.agreePre}{' '}
                  <Link to="/terms" className="text-sadak-brand dark:text-[#FB923C] font-medium hover:underline">
                    {t.terms}
                  </Link>{' '}
                  {t.agreeMid}{' '}
                  <Link to="/privacy" className="text-sadak-brand dark:text-[#FB923C] font-medium hover:underline">
                    {t.privacy}
                  </Link>
                  {t.agreePost}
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
                  {t.submitting}
                </>
              ) : (
                t.submit
              )}
            </button>
          </form>

          {/* Log-in link */}
          <p className="text-sm text-sadak-muted text-center mt-6">
            {t.haveAccount}{' '}
            <Link
              to="/login"
              className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline"
            >
              {t.loginLink}
            </Link>
          </p>

        </div>
      </div>

    </AuthShell>
  )
}
