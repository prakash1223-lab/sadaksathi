/**
 * sheetParts.jsx
 *
 * Shared sheet primitives used by SuggestionsSheet and CommentsSheet.
 *   - SheetDotsMenu   — three-dot dropdown, z-[1300] above the sheet
 *   - SheetMenuItem   — a single row inside SheetDotsMenu
 *   - FlagModal       — inline flag / "Report a problem" bottom sheet
 */

import { useState, useEffect, useRef } from 'react'
import { X, Loader2, MoreVertical } from 'lucide-react'
import { createFlag } from '../../api/flags'
import { showGlobalToast } from '../../utils/toast'

// ── Flag reasons (mirrors FlagSheet.jsx) ──────────────────────────────────────
const FLAG_REASONS = [
  { value: 'spam',          key: 'flag_reason_spam' },
  { value: 'abuse',         key: 'flag_reason_abuse' },
  { value: 'personal_info', key: 'flag_reason_personal_info' },
  { value: 'false_info',    key: 'flag_reason_false_info' },
  { value: 'other',         key: 'flag_reason_other' },
]

// ── SheetDotsMenu ─────────────────────────────────────────────────────────────
export function SheetDotsMenu({ children }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(o => !o) }}
        aria-label="More options"
        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-sadak-muted hover:text-sadak-ink transition-colors rounded-lg focus:outline-none focus:ring-2 focus:ring-sadak-brand/40"
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <>
          {/* Overlay to close menu on outside click */}
          <div
            className="fixed inset-0 z-[1300]"
            onClick={(e) => { e.stopPropagation(); setOpen(false) }}
            aria-hidden="true"
          />
          <div className="absolute right-0 top-full mt-1 z-[1301] bg-sadak-card border border-sadak-border rounded-xl shadow-lg min-w-[180px] py-1">
            {typeof children === 'function' ? children(() => setOpen(false)) : children}
          </div>
        </>
      )}
    </div>
  )
}

// ── SheetMenuItem ─────────────────────────────────────────────────────────────
export function SheetMenuItem({ onClick, children, destructive = false }) {
  return (
    <button
      onClick={onClick}
      style={destructive ? { color: 'var(--color-status-open)' } : undefined}
      className={[
        'w-full flex items-center gap-2 px-4 py-3 text-sm hover:bg-sadak-tint transition-colors min-h-[44px] text-left',
        destructive ? '' : 'text-sadak-ink',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

// ── FlagModal ─────────────────────────────────────────────────────────────────
/**
 * @param {object} props
 * @param {boolean}  props.open
 * @param {string}   props.targetType   e.g. 'suggestion' | 'comment'
 * @param {number|null} props.targetId
 * @param {function} props.onClose
 * @param {string}   props.lang
 * @param {function} props.t            translation fn
 */
export function FlagModal({ open, targetType, targetId, onClose, lang, t }) {
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) { setReason(''); setDetails('') }
  }, [open])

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
      showGlobalToast(t('flag_success'), 'success')
      onClose()
    } catch (err) {
      const status = err.response?.status
      if (status === 409) {
        showGlobalToast(t('flag_already'), 'error')
        onClose()
      } else if (status === 404) {
        showGlobalToast(t('flag_not_found'), 'error')
        onClose()
      } else if (status !== 429) {
        showGlobalToast(
          err.response?.data?.detail || err.response?.data?.message || t('flag_error'),
          'error',
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) return null

  return (
    <>
      <div
        className="fixed inset-0 z-[1300] bg-black/50"
        onClick={(e) => { e.stopPropagation(); onClose() }}
        aria-hidden="true"
      />
      <div
        className={[
          'fixed z-[1300] bg-sadak-card border border-sadak-border',
          'bottom-0 left-0 right-0 rounded-t-2xl',
          'md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-md md:rounded-2xl',
        ].join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={targetType === 'post' ? t('flag_title') : t('flag_menu_item')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-sadak-border">
          <h2 className="text-base font-bold text-sadak-ink">
            {targetType === 'post' ? t('flag_title') : t('flag_menu_item')}
          </h2>
          <button
            onClick={onClose}
            aria-label={t('flag_cancel')}
            className="p-2 rounded-full hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={18} className="text-sadak-muted" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-2">
          {FLAG_REASONS.map(({ value, key }) => (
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
                name="sheet-flag-reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="accent-[var(--color-brand)] shrink-0"
              />
              <span className="text-sm text-sadak-ink">{t(key)}</span>
            </label>
          ))}
        </div>

        <div className="px-5 pb-4">
          <label className="block text-xs font-semibold text-sadak-muted mb-1.5">
            {t('flag_details_label')}
          </label>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value.slice(0, 300))}
            placeholder={t('flag_details_placeholder')}
            maxLength={300}
            rows={3}
            className="w-full border border-sadak-border rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 focus:border-sadak-brand bg-sadak-bg text-sadak-ink placeholder:text-sadak-muted transition-all"
          />
          <p className="text-xs text-sadak-muted mt-1 text-right">{details.length}/300</p>
        </div>

        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={onClose}
            className="flex-1 border border-sadak-border text-sadak-muted font-semibold py-3 rounded-xl text-sm hover:bg-sadak-tint transition-colors focus:outline-none focus:ring-2 focus:ring-sadak-border min-h-[44px]"
          >
            {t('flag_cancel')}
          </button>
          <button
            onClick={handleSubmit}
            disabled={!reason || submitting}
            className="flex-1 flex items-center justify-center gap-2 bg-sadak-brand text-white font-bold py-3 rounded-xl text-sm hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none focus:ring-2 focus:ring-sadak-brand/40 min-h-[44px]"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {t('flag_submit')}
          </button>
        </div>
      </div>
    </>
  )
}
