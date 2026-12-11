/**
 * WizardLayout — shared layout wrapper for all /report/new steps.
 *
 * Mobile  : full-screen, fixed footer at bottom of viewport.
 * Desktop : centered 640 px white card, footer in-card (not fixed).
 *
 * The footer element sets --footer-h so the scroll area can pad itself
 * enough to avoid content being hidden behind the fixed footer.
 */
export default function WizardLayout({ children, header, footer, mapSlot, gpsWarning }) {
  return (
    <div className="min-h-screen bg-sadak-bg md:flex md:flex-col">
      <div className="md:max-w-[640px] md:mx-auto md:w-full md:mt-8 md:mb-8 flex flex-col min-h-screen md:min-h-0 md:bg-sadak-card md:rounded-3xl md:border md:border-sadak-border md:shadow-lg md:overflow-hidden">
        {header}

        {mapSlot && (
          <div className="h-[40vh] md:h-[360px] relative w-full">
            {mapSlot}
          </div>
        )}

        {gpsWarning && gpsWarning}

        {/* Scroll area — bottom padding leaves room for the fixed footer + phone safe area */}
        <div
          className="flex-1 px-4 pt-4 md:px-6 md:pt-5 md:pb-6"
          style={{ paddingBottom: 'calc(var(--footer-h, 80px) + env(safe-area-inset-bottom, 0px))' }}
        >
          {children}
        </div>

        {footer && (
          <div
            className="fixed bottom-0 left-0 right-0 z-20 bg-sadak-bg border-t border-sadak-border px-4 py-3 md:static md:bottom-auto md:bg-sadak-card md:px-6 md:py-4 md:border-t md:border-sadak-border"
            style={{ '--footer-h': '80px' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
