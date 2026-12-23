/**
 * PhoneCodeStep — reusable OTP verification panel for signup.
 *
 * Props
 * -----
 * phone          {string}   10-digit local number (e.g. "9812345678"), no +977
 * lang           {string}   'en' | 'ne'
 * onVerified     {fn}       called with (otp_token) when /check succeeds
 * onChangePhone  {fn}       called when user clicks "Change phone number"
 * initialCooldown {number}  seconds already elapsed since the last send
 *                           (pass RESEND_COOLDOWN - elapsed to skip the first send)
 *
 * The component never stores otp_token anywhere except the callback argument.
 */

import { useState, useRef, useEffect } from 'react'
import { AlertCircle } from 'lucide-react'
import { sendOtp, checkOtp } from '../api/auth'
import { AUTH_TEXT } from '../i18n/auth'

const RESEND_COOLDOWN = 60 // seconds

// ── Helpers ───────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-red-600 text-xs mt-1.5 flex items-center gap-1">
      <AlertCircle size={12} className="shrink-0" />
      {message}
    </p>
  )
}

function mapCheckError(err, t, lang) {
  if (!err?.response) return t.errNoResponse
  const { status, data } = err.response
  const detail = typeof data?.detail === 'string' ? data.detail : ''
  if (status === 400) return t.errWrongCode
  if (status === 429) {
    if (lang === 'ne') {
      return detail.toLowerCase().includes('seconds') ? t.errRateLimitWait : t.errRateLimit
    }
    return detail || t.errGeneric
  }
  return t.errGeneric
}

function mapSendError(err, t, lang) {
  if (!err?.response) return t.errNoResponse
  const { status, data } = err.response
  const detail = typeof data?.detail === 'string' ? data.detail : ''
  if (status === 429) {
    if (lang === 'ne') {
      return detail.toLowerCase().includes('seconds') ? t.errRateLimitWait : t.errRateLimit
    }
    return detail || t.errGeneric
  }
  if (status === 502) {
    if (lang === 'ne') return t.errSms
    return detail || t.errGeneric
  }
  return detail || t.errGeneric
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function PhoneCodeStep({
  phone,
  lang = 'en',
  onVerified,
  onChangePhone,
  initialCooldown = RESEND_COOLDOWN,
}) {
  const t = (AUTH_TEXT[lang] ?? AUTH_TEXT.en).phoneCode

  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [codeTouched, setCodeTouched] = useState(false)
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)

  const [resendCooldown, setResendCooldown] = useState(
    Math.max(0, Math.min(initialCooldown, RESEND_COOLDOWN))
  )
  const [resendLoading, setResendLoading] = useState(false)

  const [announcement, setAnnouncement] = useState('')
  const codeRef = useRef(null)

  // ── cooldown ticker ──────────────────────────────────────────────────────

  useEffect(() => {
    if (resendCooldown <= 0) return
    const id = setTimeout(() => setResendCooldown((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [resendCooldown])

  // ── focus code input on mount ────────────────────────────────────────────

  useEffect(() => {
    codeRef.current?.focus()
  }, [])

  // ── shared classes ───────────────────────────────────────────────────────

  const inputBase =
    'w-full text-sm text-sadak-ink bg-white outline-none focus:ring-2 focus:ring-sadak-brand focus:ring-offset-1 transition-shadow'

  const wrapperCls = (hasError) =>
    `flex rounded-xl border overflow-hidden transition-shadow ${
      hasError
        ? 'border-red-400'
        : 'border-[#918C82] dark:border-[#78716C] focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
    }`

  // ── validation ───────────────────────────────────────────────────────────

  function validateCode(value) {
    if (!/^\d{6}$/.test(value.trim())) return t.errInvalidCode
    return ''
  }

  // ── handlers ─────────────────────────────────────────────────────────────

  const handleCodeChange = (e) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(val)
    if (codeTouched) setCodeError(validateCode(val))
    setServerError('')
  }

  const handleCodeBlur = () => {
    setCodeTouched(true)
    const msg = validateCode(code)
    setCodeError(msg)
    if (msg) setAnnouncement(msg)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const msg = validateCode(code)
    if (msg) {
      setCodeTouched(true)
      setCodeError(msg)
      setAnnouncement(msg)
      codeRef.current?.focus()
      return
    }
    setLoading(true)
    setServerError('')
    try {
      const fullPhone = '+977' + phone
      const res = await checkOtp(fullPhone, code, 'signup')
      onVerified(res.data.otp_token)
    } catch (err) {
      const errMsg = mapCheckError(err, t, lang)
      setServerError(errMsg)
      setAnnouncement(errMsg)
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    if (resendCooldown > 0 || resendLoading) return
    setResendLoading(true)
    setServerError('')
    try {
      await sendOtp('+977' + phone, 'signup')
      setResendCooldown(RESEND_COOLDOWN)
    } catch (err) {
      const errMsg = mapSendError(err, t, lang)
      setServerError(errMsg)
      setAnnouncement(errMsg)
    } finally {
      setResendLoading(false)
    }
  }

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Screen-reader live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">
        {t.title}
      </h1>
      <p className="text-sadak-muted text-[15px] mt-1 mb-5">
        {t.subtitle(phone)}
      </p>

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl mb-5"
        >
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span className="leading-relaxed">{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label
            htmlFor="pcs-code"
            className="block text-sm font-semibold text-sadak-ink mb-1.5"
          >
            {t.codeLabel}
          </label>
          <div className={wrapperCls(!!codeError)}>
            <input
              ref={codeRef}
              id="pcs-code"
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
                [codeError ? 'pcs-code-error' : '', 'pcs-code-hint'].filter(Boolean).join(' ') || undefined
              }
              className={`${inputBase} px-3 py-3 rounded-xl min-h-[44px] tracking-[0.25em] text-base`}
            />
          </div>
          <FieldError id="pcs-code-error" message={codeError} />
          <p id="pcs-code-hint" className="text-sadak-muted text-xs mt-1.5">
            {t.codeHint}
          </p>
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{ minHeight: '54px' }}
          className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading ? <><Spinner />{t.verifying}</> : t.verifyBtn}
        </button>
      </form>

      <div className="flex items-center justify-between mt-5 text-sm">
        <button
          type="button"
          onClick={handleResend}
          disabled={resendCooldown > 0 || resendLoading}
          className="font-semibold text-sadak-brand dark:text-[#FB923C] hover:underline disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline min-h-[44px] inline-flex items-center"
        >
          {resendLoading
            ? t.resending
            : resendCooldown > 0
              ? t.sendAgainIn(resendCooldown)
              : t.sendAgain}
        </button>
        <button
          type="button"
          onClick={onChangePhone}
          className="text-sadak-muted hover:text-sadak-ink hover:underline min-h-[44px] inline-flex items-center"
        >
          {t.changePhone}
        </button>
      </div>
    </>
  )
}
