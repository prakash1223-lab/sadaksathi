/**
 * WizardProgressBar — 4-segment horizontal progress bar for the report wizard.
 *
 * Completed and current segment: #C2410C
 * Upcoming segments: #E4E2DD
 * Height: 5px, segments rounded.
 */
export default function WizardProgressBar({ step }) {
  return (
    <div className="flex gap-1.5 px-4 pb-3" role="presentation">
      <span className="sr-only">Step {step} of 4</span>
      {[1, 2, 3, 4].map((s) => (
        <div
          key={s}
          style={{
            height: 5,
            background: s <= step ? '#C2410C' : '#E4E2DD',
          }}
          className="flex-1 rounded-full"
        />
      ))}
    </div>
  )
}
