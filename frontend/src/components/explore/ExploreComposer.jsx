import { useNavigate } from 'react-router-dom'
import { Camera } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { t } from '../../i18n'
import Avatar from '../Avatar'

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
    <div className="bg-sadak-card rounded-2xl border border-sadak-border px-3 py-2 mb-3">
      {/* Single row: avatar | text button | camera button */}
      <div className="flex items-center gap-2">
        {avatarInitial ? (
          <Avatar url={user?.avatar_url} initials={avatarInitial} size={36} />
        ) : (
          <div className="w-9 h-9 rounded-full bg-sadak-tint-2 shrink-0" />
        )}
        <button
          onClick={handleAction}
          className="flex-1 min-w-0 text-left px-3 py-2 rounded-xl border border-sadak-border bg-sadak-tint text-sadak-muted text-sm min-h-[44px] hover:bg-sadak-tint-2 transition-colors truncate"
        >
          <span className="sm:hidden">{t('composerPlaceholderShort', lang)}</span>
          <span className="hidden sm:inline">{t('composerPlaceholder', lang)}</span>
        </button>
        <button
          onClick={handleAction}
          aria-label={t('addPhotoLabel', lang)}
          className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl bg-sadak-brand hover:opacity-90 transition-opacity shrink-0"
        >
          <Camera size={18} className="text-white" />
        </button>
      </div>
    </div>
  )
}
