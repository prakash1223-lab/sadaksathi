import { useNavigate, Link } from 'react-router-dom'
import { Camera, MapPin } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { t } from '../../i18n'

export default function ExploreComposer() {
  const navigate = useNavigate()
  const { isLoggedIn, user } = useAuth()
  const { lang } = useSettings()

  const handleAction = () => {
    if (!isLoggedIn) {
      navigate('/login')
    } else {
      navigate('/explore/new')
    }
  }

  const avatarInitial = isLoggedIn && user?.name
    ? user.name.trim()[0].toUpperCase()
    : null

  return (
    <div className="bg-sadak-card rounded-2xl border border-sadak-border p-4 mb-4">
      {/* Row 1: avatar + fake input */}
      <div className="flex items-center gap-3 mb-3">
        {avatarInitial ? (
          <div
            className="w-9 h-9 rounded-full bg-sadak-tint-2 flex items-center justify-center text-sadak-text text-sm font-bold shrink-0"
          >
            {avatarInitial}
          </div>
        ) : (
          <div className="w-9 h-9 rounded-full bg-sadak-tint-2 shrink-0" />
        )}
        <button
          onClick={handleAction}
          className="flex-1 text-left px-3 py-2.5 rounded-xl border border-sadak-border bg-sadak-tint text-sadak-muted text-sm min-h-[44px] hover:bg-sadak-tint-2 transition-colors"
        >
          {t('composerPlaceholder', lang)}
        </button>
      </div>

      {/* Row 2: action buttons */}
      <div className="flex items-center gap-2">
        <button
          onClick={handleAction}
          className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm font-medium min-h-[44px] hover:bg-sadak-tint transition-colors"
        >
          <Camera size={16} className="text-sadak-muted" />
          {t('composerPhoto', lang)}
        </button>
        <button
          onClick={handleAction}
          className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-sadak-border bg-sadak-card text-sadak-text text-sm font-medium min-h-[44px] hover:bg-sadak-tint transition-colors"
        >
          <MapPin size={16} className="text-sadak-muted" />
          {t('composerArea', lang)}
        </button>
        <button
          onClick={handleAction}
          className="ml-auto px-4 py-2.5 rounded-xl bg-sadak-brand text-white text-sm font-semibold min-h-[44px] hover:opacity-85 transition-opacity"
        >
          {t('composerPost', lang)}
        </button>
      </div>

      {/* Hint line */}
      <p className="text-xs text-sadak-muted mt-3">
        {t('composerHint', lang)}{' '}
        <Link
          to="/report/new"
          className="text-sadak-brand font-medium hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {t('composerMakeReport', lang)}
        </Link>
        {' '}{t('composerHintSuffix', lang)}
      </p>
    </div>
  )
}
