import { Mountain } from 'lucide-react'

export default function Footer({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en

  return (
    <footer className="bg-white border-t border-[#E5E3DA] py-10 pb-28 md:pb-10">
      <div className="max-w-6xl mx-auto px-4">
        {/* Top row: logo + links */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 mb-6">
          {/* Logo + tagline */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-7 h-7 rounded-lg bg-[#15803D] flex items-center justify-center">
                <Mountain size={14} className="text-white" />
              </span>
              <span className="font-bold text-[#14532D] text-sm">
                SadakSathi{' '}
                <span className="font-['Mukta'] text-[#4B5563] font-normal">सडक साथी</span>
              </span>
            </div>
            <p className="text-xs text-[#4B5563] max-w-xs">
              {t(
                'A citizen project from Kathmandu. Reports here are not official government complaints.',
                'काठमाडौंको एक नागरिक परियोजना। यहाँका रिपोर्टहरू आधिकारिक सरकारी उजुरी होइनन्।'
              )}
            </p>
          </div>

          {/* Links */}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#4B5563]">
            <a href="#" className="hover:text-[#15803D] transition-colors">
              {t('About', 'हाम्रोबारे')}
            </a>
            <a href="#" className="hover:text-[#15803D] transition-colors">
              {t('Contact', 'सम्पर्क')}
            </a>
            <a href="#" className="hover:text-[#15803D] transition-colors">
              {t('Privacy policy', 'गोपनीयता नीति')}
            </a>
            <a
              href="https://github.com/prakash1223-lab/sadaksathi"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#15803D] transition-colors"
            >
              GitHub
            </a>
          </div>
        </div>

        {/* Bottom row: copyright + photo credit */}
        <div className="pt-5 border-t border-[#E5E3DA] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <p className="text-xs text-[#4B5563]">
            © {new Date().getFullYear()} SadakSathi
          </p>
          {/* Hero photo: Boudhanath aerial — credit the photographer */}
          <p className="text-xs text-[#4B5563]">
            Hero photo: Boudhanath Stupa, Kathmandu —{' '}
            <a
              href="https://unsplash.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#15803D] transition-colors"
            >
              Unsplash
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
