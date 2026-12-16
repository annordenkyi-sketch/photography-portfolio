// Loaders for the public pages. Each page is its own file, downloaded only
// when it is visited (or prefetched: the header's Portfolio link warms the
// Portfolio page on hover / focus, and once a page has loaded the others are
// fetched while the browser is idle). App.jsx and PublicNav.jsx share these,
// so a prefetch and the real visit use the very same file.
export const loadHome = () => import('./pages/Home.jsx')
export const loadPortfolio = () => import('./pages/Portfolio.jsx')
export const loadPackages = () => import('./pages/Packages.jsx')
export const loadContact = () => import('./pages/Contact.jsx')

// After the first page is up: fetch the other pages in the background. It
// waits a few seconds first, so it never competes with the first page's
// photos on a slow connection.
export function prefetchPagesWhenIdle(delayMs = 6000) {
  const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 200))
  window.setTimeout(() => idle(() => { loadHome(); loadPortfolio(); loadPackages(); loadContact() }, { timeout: 4000 }), delayMs)
}
