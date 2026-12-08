/**
 * WizardPrimaryButton — full-width primary action button for the report wizard footer.
 *
 * Valid state:   background #C2410C, white text, 54px height, border-radius 14px
 * Invalid state: same but opacity 45%, pointer-events none
 */
export default function WizardPrimaryButton({ onClick, disabled, children }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      style={{
        height: 54,
        borderRadius: 14,
        background: '#C2410C',
        color: '#FFFFFF',
        opacity: disabled ? 0.45 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
      className="w-full font-bold text-base transition-opacity active:brightness-90"
      aria-disabled={disabled}
    >
      {children}
    </button>
  )
}
