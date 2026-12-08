import { Link } from 'react-router-dom'
import { Mountain } from 'lucide-react'

/**
 * Shared logo used on Login, Signup, and Header.
 *
 * Props:
 *   variant  — 'light' (default): dark text on white/bg
 *              'dark': white text on dark panel
 *   size     — 'sm' (32px icon, text-sm) | 'md' (40px icon, text-lg, default)
 *   linkTo   — href for the wrapper Link (default '/')
 *   showNepali — show सडक साथी subtitle (default true)
 */
export default function AppLogo({
  variant = 'light',
  size = 'md',
  linkTo = '/',
  showNepali = true,
}) {
  const iconSize  = size === 'sm' ? 16 : 18
  const boxClass  = size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl'
  const textClass = size === 'sm' ? 'text-sm' : 'text-lg'
  const nameColor = variant === 'dark' ? 'text-white' : 'text-[#111111]'
  const nepaliColor = variant === 'dark' ? 'text-white/60' : 'text-[#4B5563]'

  return (
    <Link to={linkTo} className="flex items-center gap-2.5 w-fit shrink-0">
      <span className={`${boxClass} bg-[#C2410C] flex items-center justify-center`}>
        <Mountain size={iconSize} className="text-white" />
      </span>
      <span className={`font-bold ${nameColor} ${textClass} leading-tight`}>
        SadakSathi
        {showNepali && (
          <span className={`font-['Mukta'] ${nepaliColor} font-normal`}>
            {' '}सडक साथी
          </span>
        )}
      </span>
    </Link>
  )
}
