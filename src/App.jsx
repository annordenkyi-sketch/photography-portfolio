import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Home from './pages/Home.jsx'
import Portfolio from './pages/Portfolio.jsx'
import Packages from './pages/Packages.jsx'
import Contact from './pages/Contact.jsx'
import { usePageTransition } from './hooks/usePageTransition.js'
import ThemeToast from './components/ThemeToast.jsx'

// The admin area is loaded only when an /admin URL is opened.
const AdminApp = lazy(() => import('./AdminApp.jsx'))

// Old /gallery links (including ?category=…) keep working: same query
// string and hash, new path. Netlify also 301s /gallery on the server.
function LegacyGalleryRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: '/portfolio', search, hash }} replace />
}

export default function App() {
  const location = useLocation()
  usePageTransition()
  const isAdmin = location.pathname.startsWith('/admin')

  // Routes mounted directly — no page-flip wrapper. Links into /portfolio
  // and /packages get a short fade (hooks/usePageTransition.js).
  //
  // /         redirects to /home (Cover page removed)
  // /home     Home     — CREACY-style
  // /portfolio Portfolio — public photo grid (old /gallery URLs redirect here)
  // /packages Packages — legacy
  // /admin/*  Admin    — plain
  if (isAdmin) {
    return (
      <>
        <Suspense fallback={null}>
          <AdminApp />
        </Suspense>
        <ThemeToast />
      </>
    )
  }

  return (
    <>
    <ThemeToast />
    <Routes>
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="/home" element={<Home />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/portfolio" element={<Portfolio />} />
      <Route path="/packages" element={<Packages />} />
      <Route path="/gallery/*" element={<LegacyGalleryRedirect />} />
      {/* The old booking page: bookings now happen from Packages. */}
      <Route path="/book" element={<Navigate to="/packages" replace />} />
    </Routes>
    </>
  )
}
