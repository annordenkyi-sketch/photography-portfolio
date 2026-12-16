import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { usePageTransition } from './hooks/usePageTransition.js'
import ThemeToast from './components/ThemeToast.jsx'
import { loadHome, loadPortfolio, loadPackages, loadContact, prefetchPagesWhenIdle } from './routes.js'

// Each public page is its own file (routes.js), so opening one page doesn't
// download and run the code of all the others first.
const Home = lazy(loadHome)
const Portfolio = lazy(loadPortfolio)
const Packages = lazy(loadPackages)
const Contact = lazy(loadContact)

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
  // Once the first page is up, the other pages load while the browser is idle.
  useEffect(() => { if (!isAdmin) prefetchPagesWhenIdle() }, [isAdmin])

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
    <Suspense fallback={null}>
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
    </Suspense>
    </>
  )
}
