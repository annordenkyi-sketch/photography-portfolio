import { SHOWCASE } from '../../data/portfolioShowcase.js'

// Clip reveal shared by the photo row, the wall's first screen and the
// Portfolio headings (timing: SHOWCASE.reveal in data/portfolioShowcase.js).
// Only clip-path, transform and opacity are animated (Web Animations API,
// which the site-wide CSS animation kill doesn't touch). Reduced motion:
// a short fade instead.

export const reducedMotion = () => (
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
)

// A photo: uncovered from the bottom while it settles from a slight zoom.
// `delay` in ms. Returns the Animation (or null).
export function revealPhoto(img, delay = 0) {
  const R = SHOWCASE.reveal
  if (!img?.animate) return null
  if (reducedMotion()) {
    return img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: R.fadeMs, delay, easing: 'ease-out', fill: 'backwards' })
  }
  return img.animate(
    [
      { clipPath: 'inset(100% 0 0 0)', transform: `scale(${R.startScale})` },
      { clipPath: 'inset(0 0 0 0)', transform: 'scale(1)' },
    ],
    { duration: R.durationMs, delay, easing: R.ease, fill: 'backwards' },
  )
}

// A line of a heading: rises out of a clip from below.
export function revealLine(el, delay = 0) {
  const R = SHOWCASE.reveal
  if (!el?.animate) return null
  if (reducedMotion()) {
    return el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: R.fadeMs, delay, easing: 'ease-out', fill: 'backwards' })
  }
  return el.animate(
    [
      { clipPath: 'inset(0 0 100% 0)', transform: 'translate3d(0, 0.6em, 0)' },
      { clipPath: 'inset(0 0 -0.2em 0)', transform: 'none' },
    ],
    { duration: R.durationMs, delay, easing: R.ease, fill: 'backwards' },
  )
}

// Start time for the k-th neighbour (capped so long rows don't wait).
export const staggerDelay = (k) => Math.min(k, SHOWCASE.reveal.maxSteps) * SHOWCASE.reveal.staggerMs

// Run `fn` once the image has loaded (now if it already has).
export function whenLoaded(img, fn) {
  if (img.complete && img.naturalWidth) { fn(); return () => {} }
  const on = () => { img.removeEventListener('load', on); fn() }
  img.addEventListener('load', on)
  return () => img.removeEventListener('load', on)
}
