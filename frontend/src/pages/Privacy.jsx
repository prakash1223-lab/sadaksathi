import { Link } from 'react-router-dom'
import { Mountain } from 'lucide-react'

export default function Privacy() {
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

        <h1 className="text-3xl font-extrabold mb-2">Privacy Policy</h1>
        <p className="text-sadak-muted text-sm mb-8">Last updated: July 2025 (Draft)</p>

        <div className="prose prose-sm max-w-none space-y-6 text-sadak-ink">

          <section>
            <h2 className="text-lg font-bold mb-2">1. What data we collect</h2>
            <ul className="list-disc pl-5 space-y-2 text-sadak-muted leading-relaxed">
              <li>
                <strong className="text-sadak-ink">Account information:</strong> your full name and
                phone number, provided when you register.
              </li>
              <li>
                <strong className="text-sadak-ink">Report content:</strong> photos, descriptions,
                and the geographic location (GPS coordinates or map pin) of road problems you
                submit.
              </li>
              <li>
                <strong className="text-sadak-ink">Usage data:</strong> basic logs such as request
                timestamps and IP addresses, used to maintain service stability and prevent abuse.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">2. How we use your data</h2>
            <ul className="list-disc pl-5 space-y-2 text-sadak-muted leading-relaxed">
              <li>
                <strong className="text-sadak-ink">Displaying reports:</strong> your name and report
                content (photo, description, location) are shown publicly on the SadakSathi map so
                the community and authorities can see road issues.
              </li>
              <li>
                <strong className="text-sadak-ink">Account management:</strong> your phone number is
                used to authenticate you. It is never shown publicly.
              </li>
              <li>
                <strong className="text-sadak-ink">Service improvement:</strong> anonymised usage
                data may be used to understand how the platform is used and to improve it.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">3. We do not sell your data</h2>
            <p className="text-sadak-muted leading-relaxed">
              SadakSathi does not sell, rent, or trade your personal information to third parties
              for commercial purposes. Report content that you have already submitted publicly is
              not covered by this restriction, as it was submitted with the intent to be public.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">4. Data sharing</h2>
            <p className="text-sadak-muted leading-relaxed">
              We may share your data with road-authority agencies in Nepal where it is necessary to
              facilitate repair of the reported problem. We do not share personal information with
              any other third party except as required by Nepal law.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">5. Your rights</h2>
            <ul className="list-disc pl-5 space-y-2 text-sadak-muted leading-relaxed">
              <li>
                <strong className="text-sadak-ink">Access:</strong> you may request a copy of the
                personal data we hold about you.
              </li>
              <li>
                <strong className="text-sadak-ink">Correction:</strong> you may update your name via
                your profile settings.
              </li>
              <li>
                <strong className="text-sadak-ink">Deletion:</strong> you may request deletion of
                your account and associated personal data by contacting us. Note that public report
                content may remain visible in anonymised form.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold mb-2">6. Contact</h2>
            <p className="text-sadak-muted leading-relaxed">
              For any privacy-related questions or requests, contact us at{' '}
              <span className="text-sadak-ink font-medium">hello@sadaksathi.np</span> (placeholder
              — this address is not yet active).
            </p>
          </section>

        </div>
      </main>

      <footer className="border-t border-sadak-border mt-12 py-6 text-center text-xs text-sadak-muted">
        <p>
          © {new Date().getFullYear()} SadakSathi ·{' '}
          <Link to="/terms" className="hover:text-sadak-brand">Terms of Service</Link> ·{' '}
          <Link to="/" className="hover:text-sadak-brand">Home</Link>
        </p>
      </footer>
    </div>
  )
}
