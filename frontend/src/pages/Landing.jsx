import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import api from '../api/client'
import { useSettings } from '../context/SettingsContext'
import Header from '../components/home/Header'
import Hero from '../components/home/Hero'
import StatsStrip from '../components/home/StatsStrip'
import HowItWorks from '../components/home/HowItWorks'
import BeforeAfter from '../components/home/BeforeAfter'
import MapPreview from '../components/home/MapPreview'
import ReportTabs from '../components/home/ReportTabs'
import TopContributors from '../components/home/TopContributors'
import CtaBanner from '../components/home/CtaBanner'
import Footer from '../components/home/Footer'

export default function Landing() {
  const { settings } = useSettings()
  const [lang, setLang] = useState(
    () => localStorage.getItem('sadak_lang') || settings?.account?.language || 'en'
  )
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [slowWarn, setSlowWarn] = useState(false)

  const t = (en, ne) => lang === 'ne' ? ne : en

  const fetchStats = () => {
    setLoading(true)
    setError(false)
    setSlowWarn(false)

    const slow = setTimeout(() => setSlowWarn(true), 5000)

    api.get('/stats/home')
      .then(r => {
        clearTimeout(slow)
        setStats(r.data)
        setSlowWarn(false)
      })
      .catch(() => {
        clearTimeout(slow)
        setError(true)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchStats()
  }, [])

  return (
    <div
      className="min-h-screen bg-[#F7F6F1] font-['Plus_Jakarta_Sans']"
      style={{
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        overflowX: 'clip', // safety net: kills any horizontal overflow without breaking sticky/fixed
      }}
    >
      <Header onLangChange={setLang} />

      <main className="pb-20 md:pb-0">
        {/* Loading / error overlay for initial load */}
        {loading && slowWarn && (
          <div className="fixed inset-0 bg-white/80 z-40 flex items-center justify-center">
            <div className="text-center px-6">
              <div className="w-10 h-10 rounded-full border-4 border-[#15803D] border-t-transparent animate-spin mx-auto mb-4" />
              <p className="font-semibold text-[#14532D] mb-1">
                {t('Waking up the server…', 'सर्भर सुरु हुँदैछ…')}
              </p>
              <p className="text-sm text-[#4B5563]">
                {t(
                  'This can take up to a minute on the free tier.',
                  'यसमा एक मिनेटसम्म लाग्न सक्छ।'
                )}
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="max-w-md mx-auto px-4 mt-16 text-center">
            <p className="font-semibold text-[#14532D] mb-2">
              {t('Could not load page data.', 'पेज डेटा लोड गर्न सकिएन।')}
            </p>
            <p className="text-sm text-[#4B5563] mb-4">
              {t(
                'The server may be starting up. Please try again.',
                'सर्भर सुरु हुँदैछ होला। पुनः प्रयास गर्नुहोस्।'
              )}
            </p>
            <button
              onClick={fetchStats}
              className="inline-flex items-center gap-2 bg-[#15803D] text-white font-semibold px-5 py-3 rounded-xl min-h-[44px] hover:bg-[#14532D] transition-colors"
            >
              <RefreshCw size={16} />
              {t('Retry', 'पुनः प्रयास')}
            </button>
          </div>
        )}

        {!error && (
          <>
            <Hero stats={stats} lang={lang} />
            <StatsStrip stats={stats} loading={loading} error={false} onRetry={fetchStats} lang={lang} />

            <div className="pt-8 md:pt-16">
              <HowItWorks lang={lang} />
              <BeforeAfter stats={stats} lang={lang} />
              <MapPreview lang={lang} />

              {/* Reports + Contributors */}
              <section className="py-8 md:py-16 bg-white overflow-hidden">
                <div className="max-w-6xl mx-auto px-4">
                  <div className="grid md:grid-cols-3 gap-8">
                    <div className="md:col-span-2 min-w-0">
                      <ReportTabs stats={stats} lang={lang} />
                    </div>
                    <div className="min-w-0">
                      <TopContributors stats={stats} lang={lang} />
                    </div>
                  </div>
                </div>
              </section>

              <CtaBanner lang={lang} />
              <Footer lang={lang} />
            </div>
          </>
        )}
      </main>
    </div>
  )
}
