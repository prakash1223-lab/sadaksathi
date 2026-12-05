import { X } from 'lucide-react'

/**
 * Shared wizard header: X (close) left, title centre, "N/4" right,
 * 4-segment progress bar with the first `step` segments filled green.
 */
export default function WizardHeader({ step, title, onClose, ariaLabel }) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-sadak-card">
      <div className="relative flex items-center justify-between px-4 py-3 min-h-[44px]">
        <button
          onClick={onClose}
          aria-label={ariaLabel || 'Close'}
          className="w-11 h-11 -ml-1 flex items-center justify-center rounded-full text-sadak-muted active:bg-sadak-bg transition-colors"
        >
          <X size={22} />
        </button>
        <h2 className="absolute left-1/2 -translate-x-1/2 text-sm font-semibold text-sadak-text">
          {title}
        </h2>
        <span className="text-sm font-medium text-sadak-muted">{step}/4</span>
      </div>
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
