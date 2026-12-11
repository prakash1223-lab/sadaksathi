import { Link } from 'react-router-dom'
import { Mountain } from 'lucide-react'

export default function Terms() {
  return (
    <div className="min-h-screen bg-sadak-bg font-['Plus_Jakarta_Sans'] text-sadak-ink">
      {/* Header */}
      <header className="border-b border-sadak-border bg-sadak-card sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-sadak-brand flex items-center justify-center">
              <Mountain size={14} className="text-white" />
            </span>
            <span className="font-bold text-sm">SadakSathi</span>
          </Link>
          <Link
            to="/"
            className="text-xs text-sadak-muted hover:text-sadak-brand transition-colors"
          >
            ← Back to home
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        {/* Draft banner */}
        <div className="mb-8 bg-amber-50 border border-amber-300 text-amber-800 rounded-xl px-5 py-4 text-sm leading-relaxed">
          <strong>Draft — not legal advice.</strong> This document has not been reviewed by a
          lawyer. It is provided for informational purposes only and does not constitute a binding
          legal agreement until formally reviewed and published.
        </div>

        <h1 className="text-3xl font-extrabold mb-2">Terms of Service</h1>
        <p className="text-sadak-muted text-sm mb-8">Last updated: July 2025 (Draft)</p>

        <div className="prose prose-sm max-w-none space-y-6 text-sadak-ink">

          <section>
            <h2 className="text-lg font-bold mb-2">1. What is SadakSathi?</h2>
            <p className="text-sadak-muted leading-relaxed">
              SadakSathi is a civic platform that lets residents of Nepal photograph and report road
              damage — potholes, broken surfaces, flooding, and similar hazards — so that local
              authorities and the public can see where problems exist and track their resolution.
              Reports are pinned on a public map and remain visible until a road authority marks
              them as fixed.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">2. Your responsibilities</h2>
            <ul className="list-disc pl-5 space-y-2 text-sadak-muted leading-relaxed">
              <li>
                <strong className="text-sadak-ink">Report accurately.</strong> Only report genuine
                road problems in Nepal. Do not submit false, duplicate, or spam reports.
              </li>
              <li>
                <strong className="text-sadak-ink">Provide accurate contact information.</strong>{' '}
                Your phone number must be valid and belong to you.
              </li>
              <li>
                <strong className="text-sadak-ink">Do not misuse the platform.</strong> Do not use
                SadakSathi to harass others, publish private information about individuals, or
                attempt to manipulate report statuses.
              </li>
              <li>
                <strong className="text-sadak-ink">Comply with applicable law.</strong> You agree
                to use the service in compliance with all applicable laws of Nepal.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">3. Data and reports</h2>
            <p className="text-sadak-muted leading-relaxed">
              Reports you submit — including photos, location, and description — are displayed
              publicly on the SadakSathi map. Your name as registered may appear alongside your
              report. Your phone number is not shown publicly. See our{' '}
              <Link to="/privacy" className="text-sadak-brand hover:underline font-medium">
                Privacy Policy
              </Link>{' '}
              for details on how personal data is handled.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">4. No warranty</h2>
            <p className="text-sadak-muted leading-relaxed">
              SadakSathi is provided "as is" without any warranty of any kind. We do not guarantee
              that road authorities will act on reports, that the service will be available without
              interruption, or that any information displayed is current or complete.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">5. Governing law</h2>
            <p className="text-sadak-muted leading-relaxed">
              These terms are governed by the laws of Nepal. Any dispute arising from your use of
              SadakSathi shall be subject to the jurisdiction of the courts of Nepal.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">6. Changes to these terms</h2>
            <p className="text-sadak-muted leading-relaxed">
              We may update these terms from time to time. Continued use of the service after
              changes are posted constitutes your acceptance of the revised terms.
            </p>
          </section>

        </div>
      </main>

      <footer className="border-t border-sadak-border mt-12 py-6 text-center text-xs text-sadak-muted">
        <p>
          © {new Date().getFullYear()} SadakSathi ·{' '}
          <Link to="/privacy" className="hover:text-sadak-brand">Privacy Policy</Link> ·{' '}
          <Link to="/" className="hover:text-sadak-brand">Home</Link>
        </p>
      </footer>
    </div>
  )
}
