import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, AlertCircle } from 'lucide-react'
import { sendOtp, checkOtp, resetPassword } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import AuthShell from '../components/AuthShell'
import { AUTH_TEXT } from '../i18n/auth'

// ── helpers ──────────────────────────────────────────────────────────────────

const RESEND_COOLDOWN = 60 // seconds

function byteLength(str) {
  return new TextEncoder().encode(str).length
}

function mapError(err, lang, t, context) {
  if (!err.response) return t.errNoResponse
  const { status, data } = err.response
  const detail = typeof data?.detail === 'string' ? data.detail : ''
  if (status === 400) {
    if (lang === 'ne') return context === 'checkOtp' ? t.errInvalidCode : t.errGeneric
    return detail || t.errGeneric
  }
  if (status === 429) {
    if (lang === 'ne') {
      return detail.toLowerCase().includes('seconds') ? t.errRateLimit : t.errRateLimitGeneric
    }
    return detail || t.errGeneric
  }
  if (status === 502) {
    if (lang === 'ne') return t.errGeneric
    return detail || t.errGeneric
  }
  if (status === 422) return lang === 'ne' ? t.errGeneric : 'Invalid request. Please check your input.'
  return t.errGeneric
}

// ── FieldError ────────────────────────────────────────────────────────────────

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-red-600 text-xs mt-1.5 flex items-center gap-1">
      <AlertCircle size={12} className="shrink-0" />
      {message}
    </p>
  )
}

// ── Spinner ───────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

// ── main component ────────────────────────────────────────────────────────────

export default function ForgotPassword() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const { lang } = useSettings()
  const t = (AUTH_TEXT[lang] ?? AUTH_TEXT.en).forgot

  // step: 1 | 2 | 3
  const [step, setStep] = useState(1)

  // step-1 state
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [phoneTouched, setPhoneTouched] = useState(false)
  const [step1ServerError, setStep1ServerError] = useState('')
  const [step1Loading, setStep1Loading] = useState(false)

  // step-2 state
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [codeTouched, setCodeTouched] = useState(false)
  const [step2ServerError, setStep2ServerError] = useState('')
  const [step2Loading, setStep2Loading] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)
  const [resendLoading, setResendLoading] = useState(false)

  // step-3 state  (otp_token kept only in memory)
  const otpTokenRef = useRef('')
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [passwordTouched, setPasswordTouched] = useState(false)
  const [step3ServerError, setStep3ServerError] = useState('')
  const [step3Loading, setStep3Loading] = useState(false)
  const [showPw, setShowPw] = useState(false)

  // screen-reader announcement
  const [announcement, setAnnouncement] = useState('')

  const phoneRef = useRef(null)
  const codeRef = useRef(null)
  const passwordRef = useRef(null)

  // ── cooldown ticker ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (resendCooldown <= 0) return
    const id = setTimeout(() => setResendCooldown((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [resendCooldown])

  // ── shared classes ──────────────────────────────────────────────────────────

  const inputBase =
    'w-full text-sm text-sadak-ink bg-white outline-none focus:ring-2 focus:ring-sadak-brand focus:ring-offset-1 transition-shadow'

  const wrapperCls = (hasError) =>
    `flex rounded-xl border overflow-hidden transition-shadow ${
      hasError
        ? 'border-red-400'
        : 'border-[#918C82] dark:border-[#78716C] focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
    }`

  // ── validation ──────────────────────────────────────────────────────────────

  function validatePhone(value) {
    if (!/^9[6-9]\d{8}$/.test(value.trim())) return t.errInvalidPhone
    return ''
  }

  function validateCode(value) {
    if (!/^\d{6}$/.test(value.trim())) return t.errInvalidCode
    return ''
  }

  function validatePassword(value) {
    if (value.length < 6) return t.errShortPassword
    if (byteLength(value) > 72) return t.errLongPassword
    return ''
  }

  // ── step-1 handlers ─────────────────────────────────────────────────────────

  const handlePhoneChange = (e) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 10)
    setPhone(val)
    if (phoneTouched) setPhoneError(validatePhone(val))
    setStep1ServerError('')
  }

  const handlePhoneBlur = () => {
    setPhoneTouched(true)
    const msg = validatePhone(phone)
    setPhoneError(msg)
    if (msg) setAnnouncement(msg)
  }

  const doSendOtp = async () => {
    const msg = validatePhone(phone)
    if (msg) {
      setPhoneTouched(true)
      setPhoneError(msg)
      setAnnouncement(msg)
      phoneRef.current?.focus()
      return false
    }
    setStep1Loading(true)
    setStep1ServerError('')
    try {
      await sendOtp('+977' + phone)
      setResendCooldown(RESEND_COOLDOWN)
      return true
    } catch (err) {
      const errMsg = mapError(err, lang, t, 'sendOtp')
      setStep1ServerError(errMsg)
      setAnnouncement(errMsg)
      return false
    } finally {
      setStep1Loading(false)
    }
  }

  const handleStep1Submit = async (e) => {
    e.preventDefault()
    const ok = await doSendOtp()
    if (ok) setStep(2)
  }

  // ── step-2 handlers ─────────────────────────────────────────────────────────

  const handleCodeChange = (e) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(val)
    if (codeTouched) setCodeError(validateCode(val))
    setStep2ServerError('')
  }

  const handleCodeBlur = () => {
    setCodeTouched(true)
    const msg = validateCode(code)
    setCodeError(msg)
    if (msg) setAnnouncement(msg)
  }

  const handleStep2Submit = async (e) => {
    e.preventDefault()
    const msg = validateCode(code)
    if (msg) {
      setCodeTouched(true)
      setCodeError(msg)
      setAnnouncement(msg)
      codeRef.current?.focus()
      return
    }
    setStep2Loading(true)
    setStep2ServerError('')
    try {
      const res = await checkOtp('+977' + phone, code)
      otpTokenRef.current = res.data.otp_token
      setStep(3)
    } catch (err) {
      const errMsg = mapError(err, lang, t, 'checkOtp')
      setStep2ServerError(errMsg)
      setAnnouncement(errMsg)
    } finally {
      setStep2Loading(false)
    }
  }

  const handleResend = async () => {
    if (resendCooldown > 0 || resendLoading) return
    setResendLoading(true)
    setStep2ServerError('')
    try {
      await sendOtp('+977' + phone)
      setResendCooldown(RESEND_COOLDOWN)
    } catch (err) {
      const errMsg = mapError(err, lang, t, 'sendOtp')
      setStep2ServerError(errMsg)
      setAnnouncement(errMsg)
    } finally {
      setResendLoading(false)
    }
  }

  // ── step-3 handlers ─────────────────────────────────────────────────────────

  const handlePasswordChange = (e) => {
    setPassword(e.target.value)
    if (passwordTouched) setPasswordError(validatePassword(e.target.value))
    setStep3ServerError('')
  }

  const handlePasswordBlur = () => {
    setPasswordTouched(true)
    const msg = validatePassword(password)
    setPasswordError(msg)
    if (msg) setAnnouncement(msg)
  }

  const handleStep3Submit = async (e) => {
    e.preventDefault()
    const msg = validatePassword(password)
    if (msg) {
      setPasswordTouched(true)
      setPasswordError(msg)
      setAnnouncement(msg)
      passwordRef.current?.focus()
      return
    }
    setStep3Loading(true)
    setStep3ServerError('')
    try {
      const res = await resetPassword(otpTokenRef.current, password)
      login(res.data.access_token, res.data.user)
      navigate('/map', { replace: true })
    } catch (err) {
      if (err.response?.status === 400) {
        // Token expired or invalid — go back to step 1
        const detail =
          typeof err.response.data?.detail === 'string'
            ? err.response.data.detail
            : t.errGeneric
        const errMsg = lang === 'ne' ? t.errTokenExpired : detail
        setStep(1)
        setStep1ServerError(errMsg)
        setAnnouncement(errMsg)
      } else {
        const errMsg = mapError(err, lang, t, 'resetPassword')
        setStep3ServerError(errMsg)
        setAnnouncement(errMsg)
      }
    } finally {
      setStep3Loading(false)
    }
  }

  // ── render ──────────────────────────────────────────────────────────────────

  return (
    <AuthShell>

      {/* Screen-reader live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* ── Step 1: phone ── */}
      {step === 1 && (
        <>
          <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">
            {t.step1Title}
          </h1>
          <p className="text-sadak-muted text-[15px] mt-1 mb-5">{t.step1Subtitle}</p>

          {step1ServerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl mb-5"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">{step1ServerError}</span>
            </div>
          )}

          <form onSubmit={handleStep1Submit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="fp-phone"
                className="block text-sm font-semibold text-sadak-ink mb-1.5"
              >
                {t.phoneLabel}
              </label>
              <div className={wrapperCls(!!phoneError)}>
                <span className="inline-flex items-center px-3 text-sm text-sadak-muted bg-sadak-brand-tint border-r border-sadak-border shrink-0 select-none whitespace-nowrap">
                  +977
                </span>
                <input
                  ref={phoneRef}
                  id="fp-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  autoComplete="tel"
                  placeholder="98XXXXXXXX"
                  value={phone}
                  onChange={handlePhoneChange}
                  onBlur={handlePhoneBlur}
                  aria-invalid={!!phoneError}
                  aria-describedby={phoneError ? 'fp-phone-error' : undefined}
                  className={`${inputBase} px-3 py-3 rounded-r-xl min-h-[44px]`}
                />
              </div>
              <FieldError id="fp-phone-error" message={phoneError} />
            </div>

            <button
              type="submit"
              disabled={step1Loading}
              style={{ minHeight: '54px' }}
              className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {step1Loading ? <><Spinner />{t.sending}</> : t.sendCode}
            </button>
          </form>

          <p className="text-sm text-sadak-muted text-center mt-6">
            {t.rememberIt}{' '}
            <Link
              to="/login"
              className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline"
            >
              {t.loginLink}
            </Link>
          </p>
        </>
      )}

      {/* ── Step 2: OTP ── */}
      {step === 2 && (
        <>
          <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">
            {t.step2Title}
          </h1>
          <p className="text-sadak-muted text-[15px] mt-1 mb-5">
            {t.step2Subtitle(phone)}
          </p>

          {step2ServerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl mb-5"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">{step2ServerError}</span>
            </div>
          )}

          <form onSubmit={handleStep2Submit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="fp-code"
                className="block text-sm font-semibold text-sadak-ink mb-1.5"
              >
                {t.codeLabel}
              </label>
              <div className={wrapperCls(!!codeError)}>
                <input
                  ref={codeRef}
                  id="fp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder={t.codePlaceholder}
                  maxLength={6}
                  value={code}
                  onChange={handleCodeChange}
                  onBlur={handleCodeBlur}
                  aria-invalid={!!codeError}
                  aria-describedby={
                    [codeError ? 'fp-code-error' : '', 'fp-code-hint'].filter(Boolean).join(' ') || undefined
                  }
                  className={`${inputBase} px-3 py-3 rounded-xl min-h-[44px] tracking-[0.25em] text-base`}
                />
              </div>
              <FieldError id="fp-code-error" message={codeError} />
              <p id="fp-code-hint" className="text-sadak-muted text-xs mt-1.5">
                {t.codeHint}
              </p>
            </div>

            <button
              type="submit"
              disabled={step2Loading}
              style={{ minHeight: '54px' }}
              className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {step2Loading ? <><Spinner />{t.verifying}</> : t.continueBtn}
            </button>
          </form>

          <div className="flex items-center justify-between mt-5 text-sm">
            <button
              type="button"
              onClick={handleResend}
              disabled={resendCooldown > 0 || resendLoading}
              className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline min-h-[44px] inline-flex items-center"
            >
              {resendCooldown > 0 ? t.sendAgainIn(resendCooldown) : t.sendAgain}
            </button>
            <button
              type="button"
              onClick={() => { setStep(1); setCode(''); setCodeError(''); setCodeTouched(false); setStep2ServerError('') }}
              className="text-sadak-muted hover:text-sadak-ink hover:underline min-h-[44px] inline-flex items-center"
            >
              {t.changePhone}
            </button>
          </div>
        </>
      )}

      {/* ── Step 3: new password ── */}
      {step === 3 && (
        <>
          <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">
            {t.step3Title}
          </h1>
          <p className="text-sadak-muted text-[15px] mt-1 mb-5">{t.step3Subtitle}</p>

          {step3ServerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl mb-5"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">{step3ServerError}</span>
            </div>
          )}

          <form onSubmit={handleStep3Submit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="fp-password"
                className="block text-sm font-semibold text-sadak-ink mb-1.5"
              >
                {t.passwordLabel}
              </label>
              <div className={wrapperCls(!!passwordError)}>
                <input
                  ref={passwordRef}
                  id="fp-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t.passwordPlaceholder}
                  value={password}
                  onChange={handlePasswordChange}
                  onBlur={handlePasswordBlur}
                  aria-invalid={!!passwordError}
                  aria-describedby={passwordError ? 'fp-password-error' : undefined}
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
              <FieldError id="fp-password-error" message={passwordError} />
            </div>

            <button
              type="submit"
              disabled={step3Loading}
              style={{ minHeight: '54px' }}
              className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {step3Loading ? <><Spinner />{t.saving}</> : t.saveBtn}
            </button>
          </form>

          <p className="text-sm text-sadak-muted text-center mt-6">
            <Link
              to="/login"
              className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline"
            >
              {t.cancelLink}
            </Link>
          </p>
        </>
      )}

    </AuthShell>
  )
}
