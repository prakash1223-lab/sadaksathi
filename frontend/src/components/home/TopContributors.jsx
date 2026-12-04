import { Link } from 'react-router-dom'

const AVATAR_COLORS = ['#15803D', '#14532D', '#E0A100', '#7A5200', '#8A1C12']

export default function TopContributors({ stats, lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en
  const contributors = stats?.top_contributors ?? []

  if (contributors.length === 0) return null

  const top = contributors.slice(0, 3)

  return (
    <div className="bg-white border border-[#E5E3DA] rounded-2xl p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-[#14532D] font-['Plus_Jakarta_Sans']">
          {t('Top contributors', 'शीर्ष योगदानकर्ताहरू')}
        </h3>
        <span className="text-xs text-[#4B5563] bg-[#F7F6F1] border border-[#E5E3DA] px-2.5 py-1 rounded-full">
          {t('This month', 'यो महिना')}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {top.map((c, idx) => (
          <div
            key={c.id}
            className="flex items-center gap-3 p-3 rounded-xl"
            style={{
              borderLeft: idx === 0 ? '3px solid #E0A100' : '3px solid transparent',
              background: idx === 0 ? '#FFFBF0' : 'transparent',
            }}
          >
            {/* Rank */}
            <span className="text-xs font-bold text-[#4B5563] w-4 text-center">{idx + 1}</span>

            {/* Avatar */}
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
              style={{ background: AVATAR_COLORS[idx % AVATAR_COLORS.length] }}
            >
              {c.initials || c.name?.slice(0, 2).toUpperCase() || '?'}
            </div>

            {/* Name + badge */}
            <div className="min-w-0 flex-1 overflow-hidden">
              <p className="text-sm font-semibold text-[#14532D] truncate">{c.name}</p>
              {c.top_badge && (
                <span className="text-xs text-[#4B5563] bg-[#E3F1E6] px-2 py-0.5 rounded-full inline-block max-w-full truncate">
                  {c.top_badge}
                </span>
              )}
            </div>

            {/* Points */}
            <span className="text-sm font-bold text-[#15803D] shrink-0">
              {c.points.toLocaleString()}
            </span>
          </div>
        ))}
      </div>

      <p className="text-xs text-[#4B5563] mt-4 leading-relaxed">
        {t(
          'Points come from useful reports, upvotes received and fixes confirmed, not just volume.',
          'अंक उपयोगी रिपोर्ट, प्राप्त अपभोट र पुष्टि भएका समाधानबाट आउँछन्, केवल संख्याबाट होइन।'
        )}
      </p>

      <Link
        to="/leaderboard"
        className="inline-flex items-center text-sm font-semibold text-[#15803D] hover:text-[#14532D] mt-3 transition-colors"
      >
        {t('Full leaderboard', 'पूर्ण लिडरबोर्ड')} →
      </Link>
    </div>
  )
}
