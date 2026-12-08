/**
 * WizardChip — a selectable pill/chip used in the report wizard.
 *
 * Selected:   2px border #C2410C, background #F4ECE6, text #111111
 * Unselected: 1px border #E4E2DD, background white, text #111111
 */
export default function WizardChip({ selected, onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={
        selected
          ? { border: '2px solid #C2410C', background: '#F4ECE6', color: '#111111' }
          : { border: '1px solid #E4E2DD', background: '#FFFFFF', color: '#111111' }
      }
      className="min-h-[44px] px-4 py-2 rounded-full text-sm font-medium transition-colors active:opacity-80"
    >
      {children}
    </button>
  )
}
