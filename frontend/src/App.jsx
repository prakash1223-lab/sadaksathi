import { Routes, Route, Navigate, useLocation, Outlet } from 'react-router-dom'
import { useState, useEffect } from 'react'
import BottomNav from './components/home/BottomNav'
import Landing from './pages/Landing'
import MapView from './pages/MapView'
import ReportForm from './pages/ReportForm'
import ReportDetail from './pages/ReportDetail'
import Login from './pages/Login'
import Signup from './pages/Signup'
import ForgotPassword from './pages/ForgotPassword'
import Terms from './pages/Terms'
import Privacy from './pages/Privacy'
import AdminDashboard from './pages/AdminDashboard'
import Profile from './pages/Profile'
import MyReports from './pages/MyReports'
import Leaderboard from './pages/Leaderboard'
import Settings from './pages/Settings'
import { useAuth } from './context/AuthContext'
import { ReportWizardProvider } from './contexts/ReportWizardContext'
import { Step1Photo, Step2Details, Step3Location, Step4Placeholder, Step4Review } from './pages/report-v2'
import Explore from './pages/Explore'
import ExploreNew from './pages/ExploreNew'
import PostDetail from './pages/PostDetail'
import PublicProfile from './pages/PublicProfile'

// ── Global toast ─────────────────────────────────────────────────────────────
// Receives 'global-toast' events fired by the axios interceptor in client.js.
// Reuses the same visual style as the ToastList in Settings.jsx.
function GlobalToast() {
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    const handler = (e) => {
      const { message, type = 'error' } = e.detail
      const id = Date.now()
      setToasts((prev) => [...prev, { id, message, type }])
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000)
    }
    window.addEventListener('global-toast', handler)
    return () => window.removeEventListener('global-toast', handler)
  }, [])

  if (!toasts.length) return null

  return (
    <div className="fixed top-5 right-5 z-[9999] flex flex-col gap-2.5 pointer-events-none w-full max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto px-4 py-3.5 rounded-xl shadow-2xl text-sm font-medium flex items-center gap-3 min-w-[260px] border backdrop-blur-sm transition-all
            ${t.type === 'error'
              ? 'bg-red-600/95 border-red-500 text-white'
              : t.type === 'warn'
              ? 'bg-amber-500/95 border-amber-400 text-white'
              : 'bg-[#C2410C]/95 border-[#C2410C] text-white'}`}
          style={{ animation: 'toastSlide .35s cubic-bezier(0.16, 1, 0.3, 1)' }}
        >
          <span className="text-base leading-none">
            {t.type === 'error' ? '✕' : t.type === 'warn' ? '!' : '✓'}
          </span>
          <span className="leading-tight">{t.message}</span>
        </div>
      ))}
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { isLoggedIn, loading } = useAuth()
  const location = useLocation()
  if (loading) return null
  return isLoggedIn ? children : <Navigate to="/login" state={{ from: location }} replace />
}

function AdminRoute({ children }) {
  const { user, isLoggedIn, loading } = useAuth()
  if (loading) return null
  if (!isLoggedIn) return <Navigate to="/login" replace />
  if (!user?.is_admin) return <Navigate to="/map" replace />
  return children
}

// Logged-in users skip login/register → go to /map
function GuestRoute({ children }) {
  const { isLoggedIn } = useAuth()
  return isLoggedIn ? <Navigate to="/map" replace /> : children
}

// Pages with their own full-screen layout (no shared TopBar)
// /report/new* is the new wizard — full-screen, no TopBar or BottomNav.
// TopBar is now embedded in each page that uses it.
// BottomNav manages its own visibility via its SHOW_PATHS constant.

export default function App() {
  const location = useLocation()

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <GlobalToast />
      <BottomNav />
      <Routes>
        {/* Public */}
        <Route path="/"            element={<Landing />} />
        <Route path="/map"         element={<MapView />} />          {/* public — viewers don't need login */}
        <Route path="/reports/:id" element={<ReportDetail />} />
        <Route path="/posts/:id"   element={<PostDetail />} />
        <Route path="/u/:publicId" element={<PublicProfile />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/explore"     element={<Explore />} />

        {/* Auth */}
        <Route path="/login"    element={<GuestRoute><Login /></GuestRoute>} />
        <Route path="/register" element={<Navigate to="/signup" replace />} />
        <Route path="/signup"   element={<GuestRoute><Signup /></GuestRoute>} />
        <Route path="/forgot-password" element={<GuestRoute><ForgotPassword /></GuestRoute>} />
        <Route path="/terms"    element={<Terms />} />
        <Route path="/privacy"  element={<Privacy />} />

        {/* Report wizard (new 4-step flow). A single ReportWizardProvider wraps
            the whole wizard so photos and the AI result survive navigation between
            the steps. /report/v2 redirects here for backwards compatibility. */}
        <Route
          path="/report/new"
          element={
            <ReportWizardProvider>
              <Outlet />
            </ReportWizardProvider>
          }
        >
          <Route index element={<ProtectedRoute><Step1Photo /></ProtectedRoute>} />
          <Route path="details" element={<ProtectedRoute><Step2Details /></ProtectedRoute>} />
          <Route path="location" element={<ProtectedRoute><Step3Location /></ProtectedRoute>} />
          <Route path="review" element={<ProtectedRoute><Step4Review /></ProtectedRoute>} />
        </Route>

        {/* Redirect old wizard URL so bookmarks and old links still work */}
        <Route path="/report/v2" element={<Navigate to="/report/new" replace />} />
        <Route path="/report/v2/details" element={<Navigate to="/report/new/details" replace />} />
        <Route path="/report/v2/location" element={<Navigate to="/report/new/location" replace />} />
        <Route path="/report/v2/review" element={<Navigate to="/report/new/review" replace />} />

        {/* Protected */}
        <Route path="/explore/new"  element={<ProtectedRoute><ExploreNew /></ProtectedRoute>} />
        <Route path="/report/legacy" element={<ProtectedRoute><ReportForm /></ProtectedRoute>} />
        <Route path="/profile"    element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/my-reports" element={<ProtectedRoute><MyReports /></ProtectedRoute>} />
        <Route path="/settings"   element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/admin"      element={<AdminRoute><AdminDashboard /></AdminRoute>} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}
