import { useEffect, useRef, useState, useCallback } from 'react'
import { googleAuth } from '../api/auth'

// ── constants ─────────────────────────────────────────────────────────────────

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID

const TEXTS = {
  en: {
    divider:        'or use your phone number',
    phoneStep:      'One more step: add your phone number',
    googleAs:       (name, email) => `Signed in with Google as ${name} (${email})`,
    phonePlaceholder: '9XXXXXXXXX',
    phoneLabel:     'Phone number',
    continueBtn:    'Continue',
    cancelBtn:      'Cancel',
    signingIn:      'Signing in…',
    err401:         'Google sign-in failed. Please try again.',
    err409detail:   null, // use response detail as-is
    err503:         'Google login is not available right now.',
    errOther:       'Something went wrong. Please try again.',
    phoneInvalid:   'Enter a valid Nepal mobile number starting with 96–99.',
  },
  ne: {
    divider:        'वा फोन नम्बरबाट',
    phoneStep:      'एक कदम बाँकी: आफ्नो फोन नम्बर थप्नुहोस्',
    googleAs:       (name, email) => `Google मार्फत ${name} (${email}) को रूपमा साइन इन गरियो`,
    phonePlaceholder: '9XXXXXXXXX',
    phoneLabel:     'फोन नम्बर',
    continueBtn:    'जारी राख्नुहोस्',
    cancelBtn:      'रद्द गर्नुहोस्',
    signingIn:      'साइन इन हुँदैछ…',
    err401:         'गुगल साइन-इन असफल भयो। कृपया फेरि प्रयास गर्नुहोस्।',
    err409detail:   null,
    err503:         'गुगल लगइन अहिले उपलब्ध छैन।',
    errOther:       'केही गडबड भयो। कृपया फेरि प्रयास गर्नुहोस्।',
    phoneInvalid:   'सही नेपाल मोबाइल नम्बर प्रविष्ट गर्नुहोस् (96–99 बाट सुरु हुने)।',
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

export default function GoogleSignIn({ lang = 'en', onSuccess }) {
  const t = TEXTS[lang] ?? TEXTS.en

  // 'button' | 'phone'
  const [step, setStep] = useState('button')

  // credential stored when needs_phone
  const [pendingCredential, setPendingCredential] = useState(null)
  const [pendingName, setPendingName] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')

  // phone panel state
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)

  const containerRef = useRef(null)
  const phoneRef = useRef(null)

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
      setServerError(mapError(err, t))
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
      const fullPhone = '+977' + stripped
      const res = await googleAuth(pendingCredential, fullPhone)
      onSuccess(res.data)
    } catch (err) {
      const msg = mapError(err, t)
      if (err?.response?.status === 401) {
        // credential is stale — go back to button
        setServerError(msg)
        setStep('button')
      } else {
        setServerError(msg)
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
        <div className="bg-sadak-tint dark:bg-white/5 border border-sadak-border dark:border-white/10 rounded-xl p-5 space-y-4">
          <p className="text-sm font-semibold text-sadak-ink dark:text-white leading-snug">
            {t.phoneStep}
          </p>
          <p className="text-xs text-sadak-muted dark:text-white/50">
            {t.googleAs(pendingName, pendingEmail)}
          </p>

          {/* Phone input */}
          <div>
            <label
              htmlFor="google-phone"
              className="block text-sm font-semibold text-sadak-ink dark:text-white mb-1.5"
            >
              {t.phoneLabel}
            </label>
            <div
              className={`flex rounded-xl border overflow-hidden transition-shadow ${
                phoneError
                  ? 'border-red-400'
                  : 'border-sadak-border dark:border-white/10 focus-within:ring-2 focus-within:ring-sadak-brand focus-within:ring-offset-1 focus-within:border-sadak-brand'
              }`}
            >
              <span className="inline-flex items-center px-3 text-sm text-sadak-muted dark:text-white/40 bg-sadak-brand-tint dark:bg-white/5 border-r border-sadak-border dark:border-white/10 shrink-0 select-none whitespace-nowrap">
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
                className="w-full text-sm text-sadak-ink dark:text-white bg-white dark:bg-transparent outline-none focus:ring-0 px-3 py-3 rounded-r-xl min-h-[44px] disabled:opacity-50"
              />
            </div>
            {phoneError && (
              <p
                id="google-phone-error"
                role="alert"
                className="text-red-600 dark:text-red-400 text-xs mt-1.5 flex items-center gap-1"
              >
                <span>⚠</span> {phoneError}
              </p>
            )}
          </div>

          {/* Server error */}
          {serverError && (
            <p
              role="alert"
              className="text-red-600 dark:text-red-400 text-xs flex items-center gap-1"
            >
              <span>⚠</span> {serverError}
            </p>
          )}

          {/* Buttons */}
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleContinue}
              disabled={loading}
              style={{ minHeight: '44px' }}
              className="w-full bg-sadak-brand text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm transition-colors hover:bg-sadak-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? <><Spinner /> {t.continueBtn}…</> : t.continueBtn}
            </button>

            <button
              type="button"
              onClick={handleCancel}
              disabled={loading}
              style={{ minHeight: '44px' }}
              className="w-full bg-transparent border border-sadak-border dark:border-white/15 text-sadak-ink dark:text-white/80 font-medium rounded-xl flex items-center justify-center text-sm transition-colors hover:border-sadak-brand hover:text-sadak-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-sadak-brand focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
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

function mapError(err, t) {
  if (!err?.response) return t.errOther
  const { status, data } = err.response
  if (status === 401) return t.err401
  if (status === 409) return typeof data?.detail === 'string' ? data.detail : t.errOther
  if (status === 503) return t.err503
  return t.errOther
}
