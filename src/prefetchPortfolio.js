import { loadPortfolio } from './routes.js'
import { listPublicPhotos } from './services/portfolioService.js'
import { sized, isResizable } from './utils/photoUrl.js'

// Hovering or focusing "Portfolio" in the header: start downloading the
// Portfolio page and its first photos (at the size the wall uses), so the
// click opens it at once. Runs once per visit.
let done = false
export function prefetchPortfolio() {
  if (done) return
  done = true
  loadPortfolio()
  try {
    for (const p of listPublicPhotos().slice(0, 6)) {
      if (!isResizable(p.src)) continue
      const img = new Image()
      img.fetchPriority = 'low'
      img.src = sized(p.src, 480) // the width most wall tiles use
    }
  } catch { /* storage unavailable: the page still loads normally */ }
}
