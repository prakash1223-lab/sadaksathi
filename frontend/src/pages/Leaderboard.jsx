import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getLeaderboard } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import TopBar from '../components/TopBar'
import Avatar from '../components/Avatar'
import AuthorLink from '../components/AuthorLink'

const RANK_STYLE = {
  1: { badge: '🥇' },
  2: { badge: '🥈' },
  3: { badge: '🥉' },
}

export default function Leaderboard() {
  const { user } = useAuth()
  const { settings } = useSettings()
  const leaderboardEnabled = settings?.privacy?.leaderboard === true
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getLeaderboard()
      .then(res => setEntries(res.data))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="min-h-screen bg-sadak-page">
      <TopBar />
      <div className="max-w-lg mx-auto px-4 py-8">
        <div className="flex items-center gap-3 mb-6">
          <Link to="/profile" className="text-sadak-muted hover:text-sadak-text text-sm">← Back</Link>
          <h1 className="text-xl font-bold text-sadak-text">🏆 Kathmandu Leaderboard</h1>
        </div>

        {/* Banner if user has hidden themselves from leaderboard */}
        {!leaderboardEnabled && (
          <div className="bg-sadak-tint border border-sadak-border rounded-xl px-4 py-3 mb-5 flex items-start gap-3">
            <span className="text-lg shrink-0">👁️</span>
            <div>
              <p className="text-sm font-semibold text-sadak-text">You are not on the leaderboard.</p>
              <p className="text-xs text-sadak-muted mt-0.5">
                Turn it on in <Link to="/settings" className="underline font-medium text-sadak-brand">Settings → Privacy</Link> to appear in the rankings.
              </p>
            </div>
          </div>
        )}

        <p className="text-sm text-sadak-muted mb-6">
          Top reporters ranked by impact score — (fixed × 20) + (upvotes × 2) + (reports × 5)
        </p>

        {loading ? (
          <div className="text-center py-20 text-sadak-muted text-sm">Loading...</div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => {
              const style = RANK_STYLE[entry.rank]
              const isMe = user && entry.user_id === user.id

              return (
                <div
                  key={entry.rank}
                  className={`flex items-center gap-4 border border-sadak-border rounded-2xl px-4 py-3 shadow-sm transition-all bg-sadak-card ${isMe ? 'ring-2 ring-sadak-brand' : ''}`}
                >
                  {/* Rank badge */}
                  <span className="text-xl w-8 text-center font-bold shrink-0 text-sadak-muted">
                    {style?.badge || `#${entry.rank}`}
                  </span>

                  {/* Avatar */}
                  <AuthorLink publicId={entry.public_id}>
                    <Avatar url={entry.avatar_url} initials={entry.avatar_initials} size={40} variant="brand" tabIndex={-1} aria-hidden />
                  </AuthorLink>

                  {/* Name + stats */}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sadak-text text-sm flex items-center gap-1.5">
                      <AuthorLink publicId={entry.public_id} className="font-semibold text-sadak-text text-sm">
                        {entry.name}
                      </AuthorLink>
                      {isMe && <span className="text-xs bg-sadak-tint text-sadak-brand px-1.5 py-0.5 rounded-full font-medium">You</span>}
                    </p>
                    <p className="text-xs text-sadak-muted mt-0.5">
                      {entry.total_reports} reports · {entry.fixed} fixed
                    </p>
                  </div>

                  {/* Impact score */}
                  <div className="text-right shrink-0">
                    <p className="font-bold text-sadak-brand text-sm">{entry.impact_score}</p>
                    <p className="text-xs text-sadak-muted">impact</p>
                  </div>
                </div>
              )
            })}

            {entries.length === 0 && (
              <div className="text-center py-12 text-sadak-muted text-sm">
                No one has joined the leaderboard yet. You can turn it on in{' '}
                <Link to="/settings" className="underline font-medium text-sadak-brand">Settings → Privacy</Link>.
              </div>
            )}
          </div>
        )}

        <div className="mt-8 text-center">
          <Link
            to="/report/new"
            className="inline-block bg-sadak-brand hover:opacity-85 text-white font-semibold px-6 py-3 rounded-full text-sm transition-opacity"
          >
            Report a Problem to Climb the Rankings
          </Link>
        </div>
      </div>
    </div>
  )
}
