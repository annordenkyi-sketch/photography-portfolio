import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import ProtectedRoute from './components/admin/ProtectedRoute.jsx'
import AdminLayout from './components/admin/AdminLayout.jsx'
import AdminLogin from './pages/admin/AdminLogin.jsx'
import AdminDashboard from './pages/admin/AdminDashboard.jsx'
import AdminBookings from './pages/admin/AdminBookings.jsx'
import AdminCalendar from './pages/admin/AdminCalendar.jsx'
import AdminPayments from './pages/admin/AdminPayments.jsx'
import AdminNotifications from './pages/admin/AdminNotifications.jsx'
import AdminPortfolio from './pages/admin/AdminPortfolio.jsx'
import AdminSettings from './pages/admin/AdminSettings.jsx'
import { ButtonArea } from './components/ui/buttonArea.js'

// The admin area (/admin/*) — a demo: front-end only, data kept in the
// browser. App.jsx loads this file only when an /admin URL is opened, so
// public visitors never download the admin code.
export default function AdminApp() {
  // Keep the admin out of search results (also set as an X-Robots-Tag
  // header for /admin in netlify.toml, and in public/robots.txt).
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  // Buttons in the admin use the admin look (components/ui/Button.jsx).
  return (
    <ButtonArea.Provider value="admin">
    <Routes>
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/admin/bookings" element={<AdminBookings />} />
        <Route path="/admin/calendar" element={<AdminCalendar />} />
        <Route path="/admin/payments" element={<AdminPayments />} />
        <Route path="/admin/notifications" element={<AdminNotifications />} />
        <Route path="/admin/portfolio/*" element={<AdminPortfolio />} />
        <Route path="/admin/settings" element={<AdminSettings />} />
        {/* Any other /admin address (a typo, an old link) goes to the
            Dashboard instead of a blank page. */}
        <Route path="/admin/*" element={<Navigate to="/admin/dashboard" replace />} />
      </Route>
    </Routes>
    </ButtonArea.Provider>
  )
}
