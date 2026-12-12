import { useState, useEffect } from 'react'
import { X, Loader2 } from 'lucide-react'
import { createFlag } from '../api/flags'
import { showGlobalToast } from '../utils/toast'
import { useSettings } from '../context/SettingsContext'
import { t as tr } from '../i18n'

const REASONS = [
  { value: 'spam',          key: 'flag_reason_spam' },
  { value: 'abuse',         key: 'flag_reason_abuse' },
  { value: 'personal_info', key: 'flag_reason_personal_info' },
  { value: 'false_info',    key: 'flag_reason_false_info' },
  { value: 'other',         key: 'flag_reason_other' },
]

export default function FlagSheet({ open, onClose, targetType, targetId, onDone }) {
  const { lang } = useSettings()
  const [reason,      setReason]      = useState('')
  const [details,     setDetails]     = useState('')
  const [submitting,  setSubmitting]  = useState(false)

  // Reset form whenever the sheet opens
  useEffect(() => {
    if (open) {
      setReason('')
      setDetails('')
    }
  }, [open])

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  const handleSubmit = async () => {
    if (!reason || submitting) return
    setSubmitting(true)
    try {
      await createFlag({ target_type: targetType, target_id: targetId, reason, details })
      showGlobalToast(tr('flag_success', lang), 'success')
      onDone?.()
      onClose()
    } catch (err) {
      const status = err.response?.status
      if (status === 409) {
        showGlobalToast(tr('flag_already', lang), 'error')
        onClose()
      } else if (status === 404) {
        showGlobalToast(tr('flag_not_found', lang), 'error')
        onClose()
      } else if (status === 400) {
        showGlobalToast(
          err.response?.data?.detail || err.response?.data?.message || tr('flag_error', lang),
          'error'
        )
        // do NOT close on 400
      } else if (status === 429) {
        // axios client already shows a toast for 429 — do nothing extra
      } else {
        showGlobalToast(tr('flag_error', lang), 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) return null

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet / modal */}
      {/* Mobile: slides up from bottom; Desktop: centered modal */}
      <div
        className={[
          'fixed z-50 bg-sadak-card border border-sadak-border',
          // Mobile
          'bottom-0 left-0 right-0 rounded-t-2xl',
          // Desktop override
          'md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-md md:rounded-2xl',
        ].join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={tr('flag_title', lang)}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-sadak-border">
          <h2 className="text-base font-bold text-sadak-ink">{tr('flag_title', lang)}</h2>
          <button
            onClick={onClose}
            aria-label={tr('flag_cancel', lang)}
            className="p-2 rounded-full hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={18} className="text-sadak-muted" />
          </button>
        </div>

        {/* Reason list */}
        <div className="px-5 py-4 space-y-2">
          {REASONS.map(({ value, key }) => (
            <label
              key={value}
              className={[
                'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-colors min-h-[44px]',
                reason === value
                  ? 'border-sadak-brand bg-sadak-tint'
                  : 'border-sadak-border hover:bg-sadak-tint',
              ].join(' ')}
            >
              <input
                type="radio"
                name="flag-reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="accent-[var(--color-brand)] shrink-0"
              />
              <span className="text-sm text-sadak-ink">{tr(key, lang)}</span>
            </label>
          ))}
        </div>

        {/* Details textarea */}
        <div className="px-5 pb-4">
          <label className="block text-xs font-semibold text-sadak-muted mb-1.5">
            {tr('flag_details_label', lang)}
          </label>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value.slice(0, 300))}
            placeholder={tr('flag_details_placeholder', lang)}
            maxLength={300}
            rows={3}
            className="w-full border border-sadak-border rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand bg-sadak-bg text-sadak-ink placeholder:text-sadak-muted transition-all"
          />
          <p className="text-xs text-sadak-muted mt-1 text-right">{details.length}/300</p>
        </div>

        {/* Action buttons */}
        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={onClose}
            className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-3 rounded-xl text-sm hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-border min-h-[44px]"
          >
            {tr('flag_cancel', lang)}
          </button>
          <button
            onClick={handleSubmit}
            disabled={!reason || submitting}
            className="flex-1 flex items-center justify-center gap-2 bg-sadak-brand text-white font-bold py-3 rounded-xl text-sm hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px]"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {tr('flag_submit', lang)}
          </button>
        </div>
      </div>
    </>
  )
}
