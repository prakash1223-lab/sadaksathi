import { Mountain } from 'lucide-react'

export default function Footer({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en

  return (
    <footer className="bg-white border-t border-[#E4E2DD] py-10 pb-28 md:pb-10">
      <div className="max-w-6xl mx-auto px-4">
        {/* Top row: logo + links */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 mb-6">
          {/* Logo + tagline */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-7 h-7 rounded-lg bg-[#C2410C] flex items-center justify-center">
                <Mountain size={14} className="text-white" />
              </span>
              <span className="font-bold text-[#111111] text-sm">
                Tole Sathi{' '}
                <span className="font-['Mukta'] text-[#4B5563] font-normal">टोल साथी</span>
              </span>
            </div>
            <p className="text-xs text-[#4B5563] max-w-xs mb-1">
              {t('Our tole, our voice', 'हाम्रो टोल, हाम्रो आवाज')}
            </p>
            <p className="text-xs text-[#4B5563] max-w-xs">
              {t(
                'A citizen project from Kathmandu. Reports here are not official government complaints.',
                'काठमाडौंको एक नागरिक परियोजना। यहाँका रिपोर्टहरू आधिकारिक सरकारी उजुरी होइनन्।'
              )}
            </p>
          </div>

          {/* Links */}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#4B5563]">
            <a href="#" className="hover:text-[#C2410C] transition-colors">
              {t('About', 'हाम्रोबारे')}
            </a>
            <a href="#" className="hover:text-[#C2410C] transition-colors">
              {t('Contact', 'सम्पर्क')}
            </a>
            <a href="#" className="hover:text-[#C2410C] transition-colors">
              {t('Privacy policy', 'गोपनीयता नीति')}
            </a>
            <a
              href="https://github.com/prakash1223-lab/sadaksathi"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#C2410C] transition-colors"
            >
              GitHub
            </a>
          </div>
        </div>

        {/* Bottom row: copyright + photo credit */}
        <div className="pt-5 border-t border-[#E4E2DD] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <p className="text-xs text-[#4B5563]">
            © {new Date().getFullYear()} Tole Sathi
          </p>
          {/* Hero photo: Boudhanath aerial — credit the photographer */}
          <p className="text-xs text-[#4B5563]">
            Hero photo: Boudhanath Stupa, Kathmandu —{' '}
            <a
              href="https://unsplash.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#C2410C] transition-colors"
            >
              Unsplash
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
