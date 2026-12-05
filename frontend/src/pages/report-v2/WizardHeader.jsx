import { ArrowLeft, X } from 'lucide-react'

/**
 * Shared wizard header for the report flow (v2).
 *
 * Single flex row: [back or empty 44px spacer] [title flex-1] [N/4] [X close]
 * 4-segment progress bar below.
 *
 * Props:
 *   step      (number 1-4) — controls bar fill
 *   title     (string)     — centered title
 *   onClose   (function)   — X button handler
 *   onBack    (function?)  — back arrow handler; omit on step 1 to show spacer
 *   ariaLabel (string?)    — aria-label for the close button
 */
export default function WizardHeader({ step, title, onClose, onBack, ariaLabel }) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-sadak-card">
      <div className="flex items-center px-4 py-3 min-h-[44px] gap-1">
        {/* Left: back arrow or spacer */}
        {onBack ? (
          <button
            onClick={onBack}
            aria-label="Back"
            className="w-11 h-11 flex items-center justify-center rounded-full text-sadak-muted active:bg-sadak-bg transition-colors shrink-0"
          >
            <ArrowLeft size={22} />
          </button>
        ) : (
          <div className="w-11 shrink-0" />
        )}
        {/* Title */}
        <h2 className="flex-1 text-center text-sm font-semibold text-sadak-text">{title}</h2>
        {/* Step count */}
        <span className="text-sm font-medium text-sadak-muted mr-1 shrink-0">{step}/4</span>
        {/* X close */}
        <button
          onClick={onClose}
          aria-label={ariaLabel || 'Close'}
          className="w-11 h-11 flex items-center justify-center rounded-full text-sadak-muted active:bg-sadak-bg transition-colors shrink-0"
        >
          <X size={22} />
        </button>
      </div>
      {/* Progress bar */}
      <div className="flex gap-1.5 px-4 pb-3">
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            className={`h-1.5 flex-1 rounded-full ${s <= step ? 'bg-sadak-green' : 'bg-sadak-card'}`}
          />
        ))}
      </div>
    </header>
  )
}
