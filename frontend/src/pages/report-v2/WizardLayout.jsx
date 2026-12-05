/**
 * WizardLayout — shared layout wrapper for all /report/new steps.
 *
 * Mobile  : full-screen, fixed footer at bottom of viewport.
 * Desktop : centered 640 px white card, footer in-card (not fixed).
 */
export default function WizardLayout({ children, header, footer, mapSlot, gpsWarning }) {
  return (
    <div className="min-h-screen bg-sadak-bg md:flex md:flex-col">
      <div className="md:max-w-[640px] md:mx-auto md:w-full md:mt-8 md:mb-8 flex flex-col min-h-screen md:min-h-0 md:bg-white md:rounded-3xl md:border md:border-sadak-card md:shadow-lg md:overflow-hidden">
        {header}

        {mapSlot && (
          <div className="h-[40vh] md:h-[360px] relative w-full">
            {mapSlot}
          </div>
        )}

        {gpsWarning && gpsWarning}

        <div className="flex-1 px-4 pt-4 pb-32 md:px-6 md:pt-5 md:pb-6">
          {children}
        </div>

        {footer && (
          <div className="fixed bottom-0 left-0 right-0 bg-sadak-bg border-t border-sadak-card px-4 py-3 md:static md:bottom-auto md:bg-white md:px-6 md:py-4 md:border-t md:border-sadak-card">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
