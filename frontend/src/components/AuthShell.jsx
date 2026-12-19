import { useSettings } from '../context/SettingsContext'
import AppLogo from './AppLogo'

// Temporary photo. Later: put our own photo in frontend/public and change this one line.
const AUTH_BG = '/hero-kathmandu.webp'
const FALLBACK = 'linear-gradient(160deg,#6B4331 0%,#3A2A21 55%,#1D1511 100%)'

function LangToggle() {
  const { lang, setLang } = useSettings()
  return (
    <button
      type="button"
      onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
      aria-label={lang === 'en' ? 'Switch to Nepali' : 'Switch to English'}
      className="inline-flex items-center min-h-[44px] px-4 rounded-full border border-white/45 bg-black/50 text-white text-sm font-semibold hover:border-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {lang === 'en' ? (
        <span>EN <span className="text-[#FF8A4C]">|</span> <span className="font-['Mukta']">नेपाली</span></span>
      ) : (
        <span><span className="font-['Mukta']">नेपाली</span> <span className="text-[#FF8A4C]">|</span> EN</span>
      )}
    </button>
  )
}

export default function AuthShell({ children }) {
  const { lang } = useSettings()
  const cardFont = lang === 'ne' ? "font-['Mukta']" : ''
  return (
    <div className="relative min-h-screen flex flex-col overflow-x-hidden bg-sadak-bg lg:bg-[#111111] font-['Plus_Jakarta_Sans']">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[300px] lg:h-full bg-cover bg-center"
        style={{ backgroundImage: `url(${AUTH_BG}), ${FALLBACK}` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[300px] lg:h-full bg-gradient-to-b from-black/45 via-black/35 to-black/90 lg:bg-gradient-to-r lg:from-black/85 lg:via-black/60 lg:to-black/40"
      />
      <header className="relative flex items-center justify-between px-5 pt-3 lg:px-14 lg:pt-8">
        <AppLogo variant="dark" size="md" />
        <LangToggle />
      </header>
      <main className="relative flex flex-1 flex-col lg:flex-row lg:items-center lg:gap-10 lg:px-14 lg:pb-14">
        <section className="flex min-h-[236px] flex-col justify-end gap-1 px-5 pb-12 text-white lg:min-h-0 lg:max-w-xl lg:flex-1 lg:gap-4 lg:p-0">
          <p className="hidden lg:block text-sm font-bold uppercase tracking-widest text-[#FF8A4C]">
            Our tole, our voice{' '}
            <span className="font-['Mukta'] normal-case tracking-normal text-base">· हाम्रो टोल, हाम्रो आवाज</span>
          </p>
          <p className="text-[27px] lg:text-6xl font-extrabold leading-[1.1] tracking-tight">
            Report it. <span className="lg:block">Track it.</span>
            <span className="block text-[#FF8A4C]">See it fixed.</span>
          </p>
          <p className="font-['Mukta'] text-[15px] lg:text-[22px] leading-snug text-white/90">
            आफ्नो टोलको समस्या रिपोर्ट गर्नुहोस्, समाधान हेर्नुहोस्।
          </p>
        </section>
        <div className={`relative -mt-7 flex-1 rounded-t-[28px] border border-sadak-border bg-white px-5 pb-6 pt-6 shadow-[0_-10px_30px_rgba(0,0,0,0.25)] lg:mt-0 lg:ml-auto lg:w-[440px] lg:flex-none lg:rounded-3xl lg:p-9 lg:shadow-2xl ${cardFont}`}>
          {children}
        </div>
      </main>
    </div>
  )
}
