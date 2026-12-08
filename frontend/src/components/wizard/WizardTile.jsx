/**
 * WizardTile — a selectable option tile used in the report wizard.
 *
 * Selected:   2px border #C2410C, background #F4ECE6, text #111111
 * Unselected: 1px border #E4E2DD, background white, text #111111
 */
export default function WizardTile({ selected, onClick, children, className = '' }) {
  return (
    <button
      onClick={onClick}
      style={
        selected
          ? { border: '2px solid #C2410C', background: '#F4ECE6', color: '#111111' }
          : { border: '1px solid #E4E2DD', background: '#FFFFFF', color: '#111111' }
      }
      className={`flex flex-col items-center justify-center gap-2 p-3 rounded-2xl min-h-[80px] transition-colors active:scale-95 ${className}`}
    >
      {children}
    </button>
  )
}
