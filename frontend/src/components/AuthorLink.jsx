/**
 * AuthorLink.jsx
 *
 * Renders an author name (and optionally avatar) as a tappable link to their
 * public profile /u/:publicId.
 *
 * Props:
 *   publicId       {string|null}  — if falsy, renders a plain <span>
 *   children       {ReactNode}    — the visible content (name text, avatar, etc.)
 *   className      {string}       — forwarded to the root element
 *   stopCardClick  {bool}         — when true, renders a <span role="link"> whose
 *                                   click/Enter calls navigate() and stops the
 *                                   surrounding card's click handler. Use this
 *                                   whenever the author row is inside a card that
 *                                   already has its own onClick/Link.
 */
import { useNavigate, Link } from 'react-router-dom'

export default function AuthorLink({
  publicId,
  children,
  className = '',
  stopCardClick = false,
}) {
  const navigate = useNavigate()

  // No public id — plain span, no interactivity
  if (!publicId) {
    return <span className={className}>{children}</span>
  }

  const href = `/u/${publicId}`

  // Inside a card wrapper — use a span role="link" so we never nest <a> inside <a>
  if (stopCardClick) {
    const handleClick = (e) => {
      e.preventDefault()
      e.stopPropagation()
      navigate(href)
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        navigate(href)
      }
    }
    return (
      <span
        role="link"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={`cursor-pointer hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sadak-brand py-1 -my-1 ${className}`}
      >
        {children}
      </span>
    )
  }

  // Outside a card — normal react-router Link
  return (
    <Link
      to={href}
      className={`hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sadak-brand py-1 -my-1 ${className}`}
    >
      {children}
    </Link>
  )
}
