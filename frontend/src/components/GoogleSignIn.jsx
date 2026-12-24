import { useEffect, useRef, useState, useCallback } from 'react'
import { googleAuth, getAuthConfig, sendOtp } from '../api/auth'
import PhoneCodeStep from './PhoneCodeStep'

// ── constants ─────────────────────────────────────────────────────────────────

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID

const RESEND_COOLDOWN = 60 // seconds

const TEXTS = {
  en: {
    divider:          'or use your phone number',
    phoneTitle:       'One more step',
    phoneSub:         'Add your phone number to finish.',
    phonePlaceholder: '9XXXXXXXXX',
    phoneLabel:       'Phone number',
    continueBtn:      'Continue',
    cancelBtn:        'Cancel',
    signingIn:        'Signing in…',
    err401:           'Google sign-in failed. Please try again.',
    err409detail:     null, // use response detail as-is
    err503:           'Google login is not available right now.',
    errOther:         'Something went wrong. Please try again.',
    phoneInvalid:     'Enter a valid Nepal mobile number starting with 96–99.',
    errAlreadyRegistered:
      'This phone number is already registered. Log in with your password, then link Google in Profile.',
    errSendOther:     'Could not send SMS. Please try again later.',
    errRateLimitWait: null, // en: use server detail
    errRateLimit:     null, // en: use server detail
  },
  ne: {
    divider:          'वा फोन नम्बरबाट',
    phoneTitle:       'एक कदम बाँकी',
    phoneSub:         'पूरा गर्न आफ्नो फोन नम्बर थप्नुहोस्।',
    phonePlaceholder: '9XXXXXXXXX',
    phoneLabel:       'फोन नम्बर',
    continueBtn:      'जारी राख्नुहोस्',
    cancelBtn:        'रद्द गर्नुहोस्',
    signingIn:        'साइन इन हुँदैछ…',
    err401:           'गुगल साइन-इन असफल भयो। कृपया फेरि प्रयास गर्नुहोस्।',
    err409detail:     null,
    err503:           'गुगल लगइन अहिले उपलब्ध छैन।',
    errOther:         'केही गडबड भयो। कृपया फेरि प्रयास गर्नुहोस्।',
    phoneInvalid:     'सही नेपाल मोबाइल नम्बर प्रविष्ट गर्नुहोस् (96–99 बाट सुरु हुने)।',
    errAlreadyRegistered:
      'यो फोन नम्बर पहिल्यै दर्ता भएको छ। पासवर्डबाट लगइन गर्नुहोस्, त्यसपछि प्रोफाइलमा गुगल जोड्नुहोस्।',
    errSendOther:     'SMS पठाउन सकिएन। कृपया फेरि प्रयास गर्नुहोस्।',
    errRateLimitWait: 'कृपया केही सेकेन्ड पर्खनुहोस्।',
    errRateLimit:     'धेरै पटक प्रयास भयो। केही समयपछि पुनः प्रयास गर्नुहोस्।',
  },
}

function isDarkMode() {
  return document.documentElement.classList.contains('dark')
}

let gsiScriptLoading = false
let gsiScriptLoaded = false
const gsiCallbacks = []

function loadGsiScript(cb) {
  if (gsiScriptLoaded) { cb(); return }
  gsiCallbacks.push(cb)
  if (gsiScriptLoading) return
  gsiScriptLoading = true
  const s = document.createElement('script')
  s.src = 'https://accounts.google.com/gsi/client'
  s.async = true
  s.defer = true
  s.onload = () => {
    gsiScriptLoaded = true
    gsiScriptLoading = false
    gsiCallbacks.forEach((fn) => fn())
    gsiCallbacks.length = 0
  }
  document.head.appendChild(s)
}

// ── Spinner (same visual as Login.jsx submit button) ─────────────────────────

function Spinner() {
  return (
    <svg
      className="animate-spin h-4 w-4 inline-block"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function GoogleSignIn({ lang = 'en', onSuccess, onStepChange }) {
  const t = TEXTS[lang] ?? TEXTS.en

  // 'button' | 'phone' | 'code'
  const [step, setStep] = useState('button')

  // notify parent whenever step changes
  useEffect(() => { onStepChange?.(step) }, [step])

  // credential stored when needs_phone
  const [pendingCredential, setPendingCredential] = useState(null)
  const [pendingName, setPendingName] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')

  // phone panel state
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)

  // cooldown passed to PhoneCodeStep when we transition to 'code'
  const [codeCooldown, setCodeCooldown] = useState(RESEND_COOLDOWN)
  // stripped 10-digit phone for PhoneCodeStep
  const [codePhone, setCodePhone] = useState('')

  const containerRef = useRef(null)
  const phoneRef = useRef(null)
  // tracks {phone, ts} of the last successful /send so we can skip re-sending
  const lastSentAtRef = useRef(null)

  // ── render the Google button ──────────────────────────────────────────────

  const renderButton = useCallback(() => {
    const container = containerRef.current
    if (!container || !window.google?.accounts?.id) return

    const dark = isDarkMode()
    const width = Math.min(container.offsetWidth || 400, 400)

    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: handleCredential,
      auto_select: false,
    })

    window.google.accounts.id.renderButton(container, {
      type: 'standard',
      theme: dark ? 'filled_black' : 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width,
    })
  }, []) // handleCredential is stable via useCallback below, but we ref it

  // ── credential callback from Google ──────────────────────────────────────

  const handleCredential = useCallback(async (response) => {
    const credential = response.credential
    setServerError('')
    setLoading(true)
    try {
      const res = await googleAuth(credential)
      if (res.data.needs_phone) {
        setPendingCredential(credential)
        setPendingName(res.data.name)
        setPendingEmail(res.data.email)
        setPhone('')
        setPhoneError('')
        setStep('phone')
      } else {
        onSuccess(res.data)
      }
    } catch (err) {
      setServerError(mapError(err, t, lang))
      // Stay on button step, re-render button after error clears
    } finally {
      setLoading(false)
    }
  }, [onSuccess, t])

  // ── initialize GSI once script is ready ──────────────────────────────────

  useEffect(() => {
    if (!CLIENT_ID) return
    loadGsiScript(() => {
      // renderButton reads containerRef, so it's called after mount
      requestAnimationFrame(renderButton)
    })
  }, [renderButton])

  // Re-render button whenever we return to the button step
  useEffect(() => {
    if (step === 'button' && gsiScriptLoaded) {
      requestAnimationFrame(renderButton)
    }
  }, [step, renderButton])

  // ── phone panel handlers ──────────────────────────────────────────────────

  function validatePhone(value) {
    const stripped = value.trim().replace(/\D/g, '')
    if (!/^9[6-9]\d{8}$/.test(stripped)) return t.phoneInvalid
    return ''
  }

  const handlePhoneChange = (e) => {
    setPhone(e.target.value)
    setPhoneError('')
    setServerError('')
  }

  const handleCancel = () => {
    setStep('button')
    setPendingCredential(null)
    setServerError('')
    setPhoneError('')
    setPhone('')
  }

  const handleContinue = async () => {
    const stripped = phone.trim().replace(/\D/g, '')
    const err = validatePhone(phone)
    if (err) { setPhoneError(err); phoneRef.current?.focus(); return }

    setServerError('')
    setLoading(true)
    try {
      // Check whether phone OTP is required.
      let requireOtp = false
      try {
        const cfg = await getAuthConfig()
        requireOtp = !!cfg.data?.require_phone_otp
      } catch {
        requireOtp = false
      }

      const fullPhone = '+977' + stripped

      if (!requireOtp) {
        // Switch off — proceed as today.
        const res = await googleAuth(pendingCredential, fullPhone)
        onSuccess(res.data)
        return
      }

      // Switch on — send OTP (or skip if one was sent < 60 s ago for this phone).
      const now = Date.now()
      const lastSent = lastSentAtRef.current
      const elapsed = lastSent ? Math.floor((now - lastSent.ts) / 1000) : RESEND_COOLDOWN + 1
      const remaining = RESEND_COOLDOWN - elapsed

      if (remaining > 0 && lastSent?.phone === stripped) {
        // A code was already sent recently for this phone — skip the send.
        setCodePhone(stripped)
        setCodeCooldown(remaining)
        setStep('code')
        return
      }

      // Send fresh code.
      await sendOtp(fullPhone, 'signup')
      lastSentAtRef.current = { ts: Date.now(), phone: stripped }
      setCodePhone(stripped)
      setCodeCooldown(RESEND_COOLDOWN)
      setStep('code')
    } catch (err) {
      if (err?.response?.status === 401) {
        // Stale credential — go back to button.
        setServerError(mapError(err, t, lang))
        setStep('button')
      } else if (
        err?.response?.status === 400 &&
        typeof err.response.data?.detail === 'string' &&
        err.response.data.detail.toLowerCase().includes('already registered')
      ) {
        setServerError(t.errAlreadyRegistered)
      } else if (err?.response?.status === 429) {
        const detail = typeof err.response.data?.detail === 'string' ? err.response.data.detail : ''
        if (lang === 'ne') {
          setServerError(detail.toLowerCase().includes('seconds') ? t.errRateLimitWait : t.errRateLimit)
        } else {
          setServerError(detail || t.errSendOther)
        }
      } else if (err?.response?.status === 502) {
        const detail = typeof err.response?.data?.detail === 'string' ? err.response.data.detail : ''
        setServerError(lang === 'ne' ? t.errSendOther : (detail || t.errSendOther))
      } else if (err?.response) {
        // Other errors (409, 503…)
        const msg = mapError(err, t, lang) || t.errSendOther
        setServerError(msg)
      } else {
        setServerError(t.errSendOther)
      }
    } finally {
      setLoading(false)
    }
  }

  // Called by PhoneCodeStep once /check succeeds.
  const handleCodeVerified = async (otp_token) => {
    setLoading(true)
    setServerError('')
    try {
      const fullPhone = '+977' + codePhone
      const res = await googleAuth(pendingCredential, fullPhone, otp_token)
      onSuccess(res.data)
    } catch (err) {
      if (err?.response?.status === 401) {
        setServerError(mapError(err, t, lang))
        setStep('button')
      } else {
        setServerError(mapError(err, t, lang))
        setStep('phone')
      }
    } finally {
      setLoading(false)
    }
  }

  // ── bail out if no client ID ──────────────────────────────────────────────

  if (!CLIENT_ID) return null

  // ── render ────────────────────────────────────────────────────────────────

  const fontClass = lang === 'ne' ? "font-['Mukta']" : ''

  return (
    <div className={`mb-5 ${fontClass}`}>
      {/* ── Code verification step ── */}
      {step === 'code' && (
        <PhoneCodeStep
          phone={codePhone}
          lang={lang}
          initialCooldown={codeCooldown}
          onVerified={handleCodeVerified}
          onChangePhone={() => {
            setStep('phone')
            setServerError('')
          }}
        />
      )}

      {step === 'button' && (
        <div>
          {/* Error from a previous credential attempt */}
          {serverError && (
            <p
              role="alert"
              className="text-red-600 dark:text-red-400 text-xs mb-3 flex items-center gap-1"
            >
              <span>⚠</span> {serverError}
            </p>
          )}

          {/* Loading row — shown only while request is in flight */}
          {loading && (
            <div
              className="flex items-center justify-center gap-2 text-sm text-sadak-muted dark:text-white/50 mb-2"
              style={{ minHeight: '44px' }}
            >
              <Spinner /> {t.signingIn}
            </div>
          )}

          {/* Google renders its button into this div — always mounted so the
              button survives a failed request without needing a re-render */}
          <div
            ref={containerRef}
            className={`w-full${loading ? ' hidden' : ''}`}
            style={{ minHeight: '44px', colorScheme: 'light' }}
          />

          {/* Divider */}
          <div className="flex items-center gap-3 mt-4">
            <div className="flex-1 h-px bg-sadak-border dark:bg-white/10" />
            <span className="text-xs text-sadak-muted dark:text-white/40 select-none shrink-0">
              {t.divider}
            </span>
            <div className="flex-1 h-px bg-sadak-border dark:bg-white/10" />
          </div>
        </div>
      )}

      {step === 'phone' && (
        <div className={lang === 'ne' ? "font-['Mukta']" : ''}>
          <h1 className="text-[28px] lg:text-3xl font-extrabold text-sadak-ink leading-tight">{t.phoneTitle}</h1>
          <p className="text-sadak-muted text-[15px] mt-1 mb-5">{t.phoneSub}</p>

          {/* Identity chip */}
          <div className="flex items-center gap-3 p-3 rounded-xl border border-sadak-border bg-sadak-tint mb-5">
            <div className="w-9 h-9 rounded-full border border-sadak-border bg-white flex items-center justify-center shrink-0">
              <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-bold text-sadak-ink leading-tight truncate">{pendingName}</p>
              <p className="text-[13px] text-sadak-muted truncate">{pendingEmail} · Google</p>
            </div>
          </div>

          {/* Phone input */}
          <div className="mb-4">
            <label
              htmlFor="google-phone"
              className="block text-sm font-semibold text-sadak-ink mb-1.5"
            >
              {t.phoneLabel}
            </label>
            <div
              className={`flex rounded-xl border overflow-hidden transition-shadow ${
                phoneError
                  ? 'border-red-400'
                  : 'border-[#918C82] dark:border-[#78716C] focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
              }`}
            >
              <span className="inline-flex items-center px-3 text-sm text-sadak-muted bg-sadak-brand-tint border-r border-sadak-border shrink-0 select-none whitespace-nowrap">
                +977
              </span>
              <input
                ref={phoneRef}
                id="google-phone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                autoComplete="tel"
                placeholder={t.phonePlaceholder}
                value={phone}
                onChange={handlePhoneChange}
                disabled={loading}
                aria-invalid={!!phoneError}
                aria-describedby={phoneError ? 'google-phone-error' : undefined}
                className="w-full text-sm text-sadak-ink bg-white outline-none focus:ring-0 px-3 py-3 rounded-r-xl min-h-[44px] disabled:opacity-50"
              />
            </div>
            {phoneError && (
              <p
                id="google-phone-error"
                role="alert"
                className="text-red-600 text-xs mt-1.5 flex items-center gap-1"
              >
                <span>⚠</span> {phoneError}
              </p>
            )}
          </div>

          {/* Server error */}
          {serverError && (
            <p
              role="alert"
              className="text-red-600 dark:text-red-400 text-xs mb-4 flex items-center gap-1"
            >
              <span>⚠</span> {serverError}
            </p>
          )}

          {/* Buttons */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleContinue}
              disabled={loading}
              className="w-full min-h-[54px] bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-brand-dark disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2"
            >
              {loading ? <><Spinner /> {t.continueBtn}…</> : t.continueBtn}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl border border-[#918C82] dark:border-[#78716C] text-sadak-ink font-semibold flex items-center justify-center text-sm transition-colors hover:border-sadak-brand disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand"
            >
              {t.cancelBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── error mapper ──────────────────────────────────────────────────────────────

function mapError(err, t, lang) {
  if (!err?.response) return t.errOther
  const { status, data } = err.response
  if (status === 401) return t.err401
  if (status === 409) {
    if (lang === 'ne') return t.errAlreadyRegistered
    return typeof data?.detail === 'string' ? data.detail : t.errOther
  }
  if (status === 503) return t.err503
  return t.errOther
}
