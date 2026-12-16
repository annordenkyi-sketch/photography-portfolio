import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { introSettings } from '../../data/portfolioShowcase.js'
import Button from '../ui/Button.jsx'

// Preloader intro for a showcase category (Portfolio → Wedding).
//
//   1. Dark screen with a thin progress line (no title, no numbers). The
//      line follows the real loading of the photos the wall shows first
//      (`progress`, up to 6), never faster than SHOWCASE.intro.minCountMs.
//      On a fresh page load the same dark screen is already drawn by plain
//      CSS in index.html (#boot-intro) before any JavaScript runs; this
//      component takes over from it seamlessly. The page starts to show no
//      sooner than SHOWCASE.intro.minTotalMs after that screen appeared.
//   2. A few photos flash in one after another, stacked, each opening in a
//      masked frame (clip-path).
//   3. The screen lifts away upward (a curtain wipe) and `onReveal` fires so
//      the page can slide its heading in letter by letter and stagger the
//      photos in. `onDone` fires when the curtain has gone; the parent then
//      removes this overlay.
//
// Only transform, opacity and clip-path animate (Web Animations API). It
// never waits for photos longer than SHOWCASE.intro.maxWaitMs, and finishes
// after SHOWCASE.intro.timeoutMs even if photos fail to load. "Skip" appears after
// a second (Escape skips too). Reduced motion: a short fade instead. While
// it plays the rest of the page is inert, so keyboard focus can't slip
// behind it; the page stays in the document for search engines throughout.
// Animations pause while the tab is hidden.

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const EASE_CURTAIN = 'cubic-bezier(0.76, 0, 0.24, 1)'
// Where the flashed frames sit around the centre (% of a frame's size).
const FRAME_SPOTS = [
  { x: -16, y: -6 },
  { x: 12, y: 5 },
  { x: -5, y: 9 },
  { x: 7, y: -9 },
]

// When the plain-CSS intro screen (index.html) appeared, if it did: the
// minimum time counts from there. Read once.
function bootShownAt() {
  const t = window.__bootIntroAt
  window.__bootIntroAt = undefined
  return typeof t === 'number' ? t : null
}

export default function ShowcaseIntro({ title, images, ready = true, variant = 'full', progress, onReveal, onDone }) {
  // 'full' (first visit in a page load) or 'short' (later visits).
  const S = introSettings(variant)
  const rootRef = useRef(null)
  const contentRef = useRef(null)
  const lineRef = useRef(null)
  const frameRefs = useRef([])
  // Skip / Escape: before the sequence has started it fades out at once;
  // once it runs, it switches to the quick curtain (set below).
  const skipRef = useRef(() => forceCloseRef.current())
  const forceCloseRef = useRef(() => {})
  const [showSkip, setShowSkip] = useState(false)
  const flashes = images.slice(0, S.flashCount)
  // Shared by the sequence and the hard time limit below.
  const mountedAt = useRef(performance.now())
  // { at: when the intro screen appeared, boot: drawn by index.html on a
  // fresh page load (times then count from the start of the page load) }
  const [appeared] = useState(() => { const b = bootShownAt(); return { at: b ?? performance.now(), boot: b != null } })
  const shownAt = appeared.at
  const liftingRef = useRef(false)
  const onRevealRef = useRef(onReveal)
  onRevealRef.current = onReveal
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  // Hard limit, counted from the moment the intro appears: whatever happens
  // (photo list never arrives, a photo hangs, an error), it fades out and
  // the page is handed back. The parent then removes it from the DOM.
  forceCloseRef.current = () => {
    if (liftingRef.current) return
    liftingRef.current = true
    onRevealRef.current?.()
    const root = rootRef.current
    const done = () => onDoneRef.current?.()
    if (!root) { done(); return }
    root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).finished.then(done, done)
  }
  useEffect(() => {
    const limit = window.setTimeout(() => forceCloseRef.current(), S.timeoutMs + S.liftMs + 400)
    const skip = window.setTimeout(() => setShowSkip(true), S.skipAfterMs)
    return () => { window.clearTimeout(limit); window.clearTimeout(skip) }
  }, [S.timeoutMs, S.liftMs, S.skipAfterMs])

  // The rest of the page is inert until the intro has finished.
  useLayoutEffect(() => {
    // Take over from the plain-CSS intro screen drawn before the JavaScript.
    document.documentElement.classList.remove('boot-portfolio')
    const root = rootRef.current
    const siblings = root ? [...root.parentElement.children].filter((el) => el !== root && !el.inert) : []
    siblings.forEach((el) => { el.inert = true })
    return () => siblings.forEach((el) => { el.inert = false })
  }, [])

  // Starts once the photo list is known (`ready`); until then the dark
  // screen simply covers the page.
  useEffect(() => {
    const root = rootRef.current
    if (!root || !ready) return undefined
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const anims = []
    const timers = []
    let raf = 0
    let lifting = false
    let finished = false

    // ---- Wait for the photos the wall shows first (`progress`), which
    // include the ones that flash here (same files, no extra downloads).
    // A photo the image server is slow to deliver can't hold the intro up:
    // after S.maxWaitMs (from appearing) it simply carries on.
    const list = images.slice(0, S.flashCount)
    let loaded = 0
    let allLoaded = false
    const preload = ({ src, srcset, sizes }) => {
      const img = new Image()
      img.decoding = 'async'
      if (srcset) { img.sizes = sizes; img.srcset = srcset }
      img.src = src
      const done = () => { loaded += 1 }
      ;(img.decode ? img.decode() : Promise.resolve()).then(done, done)
    }
    list.forEach((im) => preload(im))
    // Stop waiting for photos: S.maxWaitMs after this intro appeared, and on
    // a fresh page load no later than S.maxWaitFromLoadMs after the page
    // started loading (so the curtain lifts by about 4 s even on a slow
    // phone; photos still on their way show over their blurred previews).
    const waitUntil = appeared.boot
      ? Math.min(mountedAt.current + S.maxWaitMs, Math.max(S.maxWaitFromLoadMs, mountedAt.current + 300))
      : mountedAt.current + S.maxWaitMs
    timers.push(window.setTimeout(() => { allLoaded = true }, Math.max(0, waitUntil - performance.now())))

    const finish = () => {
      if (finished) return
      finished = true
      onDoneRef.current?.()
    }

    // ---- 3. Curtain: the screen lifts away and the page comes in ----
    const lift = (ms) => {
      if (lifting || liftingRef.current) return
      lifting = true
      liftingRef.current = true
      cancelAnimationFrame(raf)
      timers.forEach((t) => window.clearTimeout(t))
      onRevealRef.current?.()
      if (reduced) {
        const a = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: S.reducedFadeMs, easing: 'ease-out', fill: 'forwards' })
        a.finished.then(finish, finish)
        return
      }
      const a = root.animate(
        [{ clipPath: 'inset(0 0 0% 0)' }, { clipPath: 'inset(0 0 100% 0)' }],
        { duration: ms, easing: EASE_CURTAIN, fill: 'forwards' },
      )
      anims.push(a)
      anims.push(contentRef.current.animate(
        [{ transform: 'none' }, { transform: 'translate3d(0, -14vh, 0)' }],
        { duration: ms, easing: EASE_CURTAIN, fill: 'forwards' },
      ))
      a.finished.then(finish, finish)
    }
    skipRef.current = () => lift(S.skipLiftMs)
    if (liftingRef.current) return undefined // already skipped / timed out

    // ---- 2. Photos flash in, stacked, each in a masked frame ----
    const flash = () => {
      // Only photos that have arrived flash in (no empty frames).
      const frames = frameRefs.current.filter((f) => {
        const im = f?.querySelector('img')
        return im && im.complete && im.naturalWidth > 0
      })
      frames.forEach((frame, i) => {
        const delay = i * S.flashStepMs
        anims.push(frame.animate(
          [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)' }],
          { duration: S.flashRevealMs, delay, easing: EASE_OUT, fill: 'both' },
        ))
        const img = frame.querySelector('img')
        if (img) {
          anims.push(img.animate(
            [{ transform: 'scale(1.2)' }, { transform: 'scale(1)' }],
            { duration: S.flashRevealMs + 300, delay, easing: EASE_OUT, fill: 'both' },
          ))
        }
      })
      const total = frames.length ? (frames.length - 1) * S.flashStepMs + S.flashRevealMs : 0
      timers.push(window.setTimeout(() => lift(S.liftMs), total))
    }

    // ---- 1. Counter follows the real loading ----
    // Even when the photos are already cached, the page starts to show no
    // sooner than S.minTotalMs after the intro screen appeared: the counter
    // phase stretches to make up the rest (the curtain lift comes after).
    const flashCount = frameRefs.current.filter(Boolean).length
    const flashTotal = flashCount ? (flashCount - 1) * S.flashStepMs + S.flashRevealMs : 0
    const minCount = reduced
      ? S.reducedCountMs
      : Math.max(S.minCountMs, S.minTotalMs - flashTotal - (performance.now() - shownAt))
    const start = performance.now()
    let shown = 0
    let last = start
    const tick = (now) => {
      const elapsed = now - start
      // Time-based easing (not per frame), so the line keeps pace on a slow
      // phone that draws few frames.
      const step = 1 - Math.exp(-(now - last) / 70)
      last = now
      const critical = progress ? progress() : 1
      const real = allLoaded ? 1 : Math.min(list.length ? loaded / list.length : 1, critical)
      const goal = Math.min(real, elapsed / minCount) * 100
      shown += (goal - shown) * step
      if (goal - shown < 1) shown = goal
      if (lineRef.current && !reduced) lineRef.current.style.transform = `scaleX(${(shown / 100).toFixed(4)})`
      if (shown >= 100 && elapsed >= minCount) {
        if (reduced) lift(0)
        else flash()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    // Reduced motion: still a visible intro — the dark screen and a full
    // (still) progress line for a moment, then a short fade.
    if (reduced && lineRef.current) lineRef.current.style.transform = 'scaleX(1)'
    raf = requestAnimationFrame(tick)

    // Animations pause while the tab is hidden.
    const onVisibility = () => anims.forEach((a) => (document.hidden ? a.pause() : a.play()))
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      timers.forEach((t) => window.clearTimeout(t))
      document.removeEventListener('visibilitychange', onVisibility)
      anims.forEach((a) => a.cancel())
    }
    // Runs once `ready`; the parent remounts it for another category.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // Escape skips (from the very start).
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); skipRef.current() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <section ref={rootRef} className="si" aria-label={`${title}: loading the photos`}>
      <div ref={contentRef} className="si-content">
        <p className="si-eyebrow" aria-hidden="true">Portfolio</p>

        <div className="si-stack" aria-hidden="true">
          {flashes.map((img, i) => {
            const spot = FRAME_SPOTS[i % FRAME_SPOTS.length]
            return (
              <div
                key={img.src}
                ref={(el) => { frameRefs.current[i] = el }}
                className="si-frame"
                style={{ '--si-x': `${spot.x}%`, '--si-y': `${spot.y}%`, zIndex: i + 1 }}
              >
                <img src={img.src} srcSet={img.srcset || undefined} sizes={img.sizes || undefined} alt="" decoding="async" />
              </div>
            )
          })}
        </div>

        <div className="si-line" aria-hidden="true"><span ref={lineRef} /></div>
      </div>

      <Button
        skin="si-skip"
        className={showSkip ? 'is-shown' : ''}
        onClick={() => skipRef.current()}
        tabIndex={showSkip ? 0 : -1}
      >
        Skip intro
      </Button>
    </section>
  )
}
