import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SHOWCASE } from '../../data/portfolioShowcase.js'
import { reducedMotion, revealPhoto, staggerDelay, whenLoaded } from './clipReveal.js'
import { isWallMoving, onWallMoving } from './wallMotion.js'
import './PhotoRow.css'

// Film-strip row under the Portfolio wall (every category; All mixes them).
// One row of photos at a fixed height, widths from each photo's shape. It
// drifts slowly in an endless loop, and can be dragged / swiped (with a
// glide), or moved with the arrow buttons. The drift pauses on hover, on
// touch, while a photo has keyboard focus, off screen, in a hidden tab,
// while the wall above is being dragged or gliding, and with the pause
// button; with reduced motion it never drifts. Clicking a
// photo opens the shared viewer at that photo.
// The whole track moves with one transform; the loop only runs while
// something is moving. Tuning: SHOWCASE.row / SHOWCASE.reveal in
// data/portfolioShowcase.js.

const FALLBACK_RATIOS = [0.8, 1.5, 1]

function hash(s) {
  let h = 7
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0
  return Math.abs(h)
}

// Box shape (width / height): the stored size where the Portfolio has one,
// kept between portrait and landscape; otherwise a fixed pick per photo.
// Fixed before the image loads, so nothing shifts.
function ratioOf(p) {
  if (p.width && p.height) return Math.min(1.6, Math.max(0.66, p.width / p.height))
  return FALLBACK_RATIOS[hash(p.id) % FALLBACK_RATIOS.length]
}

function shuffled(list, seed) {
  const a = list.slice()
  let s = seed % 4294967296 || 1
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 }
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// The order of photos in one loop (indexes into `photos`): shuffled copies
// until the loop is at least `minWidth` wide, never the same photo twice
// in a row, also where the loop joins (unless there is only one photo).
function buildSequence(photos, minWidth, height, gap) {
  const n = photos.length
  if (!n) return []
  const all = photos.map((_, i) => i)
  const seq = []
  let width = 0
  for (let round = 0; (width < minWidth || seq.length < 2) && round < 200; round += 1) {
    const chunk = shuffled(all, hash(photos[0].id) + round * 7919)
    if (n > 1 && seq.length && chunk[0] === seq[seq.length - 1]) [chunk[0], chunk[1]] = [chunk[1], chunk[0]]
    for (const i of chunk) { seq.push(i); width += height * ratioOf(photos[i]) + gap }
  }
  const ok = (k) => {
    const L = seq.length
    const prev = seq[(k - 1 + L) % L]
    const next = seq[(k + 1) % L]
    return seq[k] !== prev && seq[k] !== next
  }
  if (n > 1 && seq[seq.length - 1] === seq[0]) {
    const last = seq.length - 1
    for (let k = last - 1; k > 0; k -= 1) {
      ;[seq[k], seq[last]] = [seq[last], seq[k]]
      if (ok(k) && ok(last) && ok(k - 1) && ok((k + 1) % seq.length) && ok(0)) break
      ;[seq[k], seq[last]] = [seq[last], seq[k]]
    }
  }
  return seq
}

const easeOutCubic = (t) => 1 - (1 - t) ** 3

export default function PhotoRow({ photos, label, srcFor, onOpen, apiRef, reveal = false, onRevealed }) {
  const S = SHOWCASE.row
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))
  const height = vw <= S.phoneMaxWidth ? S.heightPhone : S.heightDesktop
  const seq = useMemo(() => buildSequence(photos, vw * S.minFillScreens, height, S.gap), [photos, vw, height, S.minFillScreens, S.gap])
  const [reduced] = useState(reducedMotion)
  const driftOn = S.autoDrift && !reduced
  const [paused, setPaused] = useState(false)

  const rootRef = useRef(null)
  const viewRef = useRef(null)
  const trackRef = useRef(null)
  const ratios = useRef(new Map()) // photo index -> natural width / height (for the viewer)
  // Another category: the same row stays mounted with the new photos.
  useEffect(() => { ratios.current.clear() }, [photos])
  const m = useRef({
    x: 0, v: 0, seqW: 0, raf: 0, last: 0, running: false,
    down: false, dragging: false, pressX: 0, lastX: 0, lastT: 0, vel: 0, suppress: false,
    hover: false, focus: false, touchUntil: 0, inView: false, paused: false, arrow: null,
  }).current

  // ---- Moving ----
  const apply = () => {
    const t = trackRef.current
    if (!t) return
    let x = m.x
    if (m.seqW > 0) { x %= m.seqW; if (x > 0) x -= m.seqW }
    t.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`
    t.__x = m.x // read by the checks
  }
  const drifting = (now) => driftOn && !m.paused && !m.hover && !m.focus && !m.down && now >= m.touchUntil && !isWallMoving()
  const busy = (now) => m.inView && !document.hidden && (m.arrow || m.dragging || Math.abs(m.v) > 0.05 || drifting(now))
  const loop = (now) => {
    const dt = m.last ? Math.min(now - m.last, 64) : 16.67
    m.last = now
    const f = dt / 16.67
    if (m.arrow) {
      const p = m.arrow.dur ? Math.min(1, (now - m.arrow.start) / m.arrow.dur) : 1
      m.x = m.arrow.from + (m.arrow.to - m.arrow.from) * easeOutCubic(p)
      if (p >= 1) m.arrow = null
    } else if (!m.dragging) {
      if (Math.abs(m.v) > 0.05) {
        m.x += m.v * f
        m.v *= S.friction ** f
      } else {
        m.v = 0
        if (drifting(now)) m.x -= (S.driftPxPerSec * dt) / 1000
      }
    }
    apply()
    if (busy(now)) m.raf = requestAnimationFrame(loop)
    else { m.running = false; m.last = 0 }
  }
  const kick = () => {
    if (m.running || !busy(performance.now())) return
    m.running = true
    m.last = 0
    m.raf = requestAnimationFrame(loop)
  }

  // Width of one loop, measured from the layout (the second copy starts
  // exactly one loop after the first).
  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return undefined
    const measure = () => {
      const first = track.querySelector('[data-copy="0"]')
      const second = track.querySelector('[data-copy="1"]')
      m.seqW = first && second ? second.offsetLeft - first.offsetLeft : 0
      apply()
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(track)
    return () => ro?.disconnect()
  }, [seq, height]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth)
    const onVis = () => kick()
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVis)
    // The wall stopped moving: the drift carries on.
    const offWall = onWallMoving((moving) => { if (!moving) kick() })
    return () => {
      offWall()
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVis)
      cancelAnimationFrame(m.raf)
      m.running = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { m.paused = paused; kick() }, [paused]) // eslint-disable-line react-hooks/exhaustive-deps

  // The photos in view when the row first appears are uncovered one after
  // another, each once its image has loaded.
  const playReveal = () => {
    const root = rootRef.current
    const view = viewRef.current
    if (!root || !view) return
    const vr = view.getBoundingClientRect()
    const visible = [...root.querySelectorAll('.pr-item')]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.right > vr.left && r.left < vr.right)
      .sort((a, b) => a.r.left - b.r.left)
    const t0 = performance.now()
    visible.forEach(({ el }, k) => {
      const img = el.querySelector('img')
      if (!img) return
      // A tiny blurred preview under this photo while it is uncovered (only
      // these first photos get one; the rest load off screen).
      if (el.dataset.blur && !el.querySelector('.pr-blur')) {
        const blur = document.createElement('span')
        blur.className = 'pr-blur'
        blur.setAttribute('aria-hidden', 'true')
        blur.style.backgroundImage = `url("${el.dataset.blur}")`
        el.prepend(blur)
      }
      el.classList.add('is-revealing')
      whenLoaded(img, () => {
        const a = revealPhoto(img, Math.max(0, t0 + staggerDelay(k) - performance.now()))
        const done = () => el.classList.remove('is-revealing')
        if (a) a.finished.then(done, done)
        else done()
      })
    })
    root.classList.remove('is-pending')
    onRevealed?.()
  }

  // ---- On screen: run; first time: the clip reveal ----
  const revealDone = useRef(!reveal)
  useEffect(() => {
    const root = rootRef.current
    if (!root || typeof IntersectionObserver === 'undefined') { m.inView = true; kick(); return undefined }
    const io = new IntersectionObserver(([e]) => {
      m.inView = e.isIntersecting
      if (e.isIntersecting) kick()
      if (e.intersectionRatio >= 0.25 && !revealDone.current) { revealDone.current = true; playReveal() }
    }, { threshold: [0, 0.25] })
    io.observe(root)
    return () => io.disconnect()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Pointer: drag / swipe with a glide; a tap opens the photo ----
  const onPointerDown = (e) => {
    if (e.button !== 0) return
    m.down = true
    m.dragging = false
    m.pressX = e.clientX
    m.lastX = e.clientX
    m.lastT = e.timeStamp
    m.vel = 0
    m.v = 0
    m.arrow = null
    if (e.pointerType !== 'mouse') m.touchUntil = Infinity
  }
  const onPointerMove = (e) => {
    if (!m.down) return
    if (!m.dragging) {
      if (Math.abs(e.clientX - m.pressX) <= S.tapSlop) return
      m.dragging = true
      viewRef.current?.setPointerCapture?.(e.pointerId)
      viewRef.current?.setAttribute('data-dragging', '')
      kick()
    }
    const dx = e.clientX - m.lastX
    const dt = Math.max(1, e.timeStamp - m.lastT)
    m.x += dx
    m.vel = 0.75 * Math.max(-S.maxSpeed, Math.min(S.maxSpeed, (dx / dt) * 16.67)) + 0.25 * m.vel
    m.lastX = e.clientX
    m.lastT = e.timeStamp
    apply()
  }
  const endPress = (e, cancelled) => {
    if (!m.down) return
    m.down = false
    if (m.dragging) {
      m.dragging = false
      viewRef.current?.removeAttribute('data-dragging')
      m.v = e.timeStamp - m.lastT > 80 ? 0 : m.vel
      if (!cancelled) { m.suppress = true; setTimeout(() => { m.suppress = false }, 0) }
    }
    if (e.pointerType !== 'mouse') {
      m.touchUntil = performance.now() + S.touchResumeMs
      setTimeout(kick, S.touchResumeMs + 30)
    }
    kick()
  }

  // ---- Arrows (keyboard users) ----
  const go = (dir) => {
    const w = (viewRef.current?.clientWidth || vw) * S.arrowStep
    m.v = 0
    m.arrow = { from: m.x, to: m.x - dir * w, start: performance.now(), dur: reduced ? 0 : S.arrowMs }
    m.inView = true
    kick()
  }

  // Keep a focused photo in view.
  const onFocus = (e) => {
    m.focus = true
    const item = e.target.closest?.('.pr-item')
    const view = viewRef.current
    if (!item || !view) return
    const r = item.getBoundingClientRect()
    const vr = view.getBoundingClientRect()
    if (r.left < vr.left) m.x += vr.left - r.left + 16
    else if (r.right > vr.right) m.x -= r.right - vr.right + 16
    apply()
  }
  const onBlur = (e) => {
    if (!rootRef.current?.contains(e.relatedTarget)) { m.focus = false; kick() }
  }

  // ---- For the viewer ----
  useImperativeHandle(apiRef, () => ({
    ratioFor: (i) => ratios.current.get(i) || null,
    // A copy of that photo fully in view (the viewer shrinks back into it).
    returnRectFor: (i) => {
      const view = viewRef.current
      if (!view) return null
      const vr = view.getBoundingClientRect()
      for (const el of rootRef.current.querySelectorAll(`.pr-item[data-index="${i}"] img`)) {
        const r = el.getBoundingClientRect()
        if (r.left >= vr.left && r.right <= vr.right) return r
      }
      return null
    },
  }))

  const open = (i, e) => {
    if (m.suppress) return
    const img = e.currentTarget.querySelector('img')
    onOpen?.(i, { rect: img.getBoundingClientRect(), src: img.currentSrc || img.src })
  }

  const items = (copy) => seq.map((i, k) => {
    const p = photos[i]
    const r = ratioOf(p)
    const w = Math.round(height * r)
    const small = srcFor(p, 480)
    const resizable = small !== srcFor(p, 960)
    return (
      <button
        key={`${copy}-${k}`}
        type="button"
        className="pr-item"
        data-copy={k === 0 ? copy : undefined}
        data-photo={p.id}
        data-index={i}
        data-ratio={r.toFixed(4)}
        data-blur={reveal ? srcFor(p, 24) : undefined}
        style={{ width: `${w}px` }}
        onClick={(e) => open(i, e)}
        aria-label={`Open “${p.title || p.category}” full size`}
        aria-hidden={copy === 1 ? 'true' : undefined}
        tabIndex={copy === 1 ? -1 : undefined}
      >
        <img
          src={small}
          srcSet={resizable ? [320, 480, 720, 960, 1280].map((x) => `${srcFor(p, x)} ${x}w`).join(', ') : undefined}
          sizes={`${w}px`}
          alt={p.alt || ''}
          width={w}
          height={height}
          loading="lazy"
          decoding="async"
          draggable="false"
          onLoad={(e) => {
            const im = e.currentTarget
            if (im.naturalWidth) ratios.current.set(i, im.naturalWidth / im.naturalHeight)
            im.closest('.pr-item')?.classList.add('is-loaded')
          }}
        />
      </button>
    )
  })

  return (
    <section
      ref={rootRef}
      className={`pr${reveal ? ' is-pending' : ''}`}
      aria-label={`More ${label} photos`}
      data-seq={seq.length}
      style={{ '--pr-h': `${height}px`, '--pr-gap': `${S.gap}px` }}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <div
        ref={viewRef}
        className="pr-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPress(e, false)}
        onPointerCancel={(e) => endPress(e, true)}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') m.hover = true }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') { m.hover = false; kick() } }}
        onClickCapture={(e) => { if (m.suppress) { e.preventDefault(); e.stopPropagation() } }}
        onDragStart={(e) => e.preventDefault()}
      >
        <div ref={trackRef} className="pr-track">
          {items(0)}
          {items(1)}
        </div>
      </div>
      <div className="pr-controls">
        <button type="button" className="pr-ctrl pr-prev" onClick={() => go(-1)} aria-label="Previous photos">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        {driftOn && (
          <button
            type="button"
            className="pr-ctrl pr-pause"
            onClick={() => setPaused((v) => !v)}
            aria-pressed={paused}
            aria-label="Pause the moving photos"
          >
            {paused ? (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5.5" width="3.6" height="13" rx="1" /><rect x="13.9" y="5.5" width="3.6" height="13" rx="1" /></svg>
            )}
          </button>
        )}
        <button type="button" className="pr-ctrl pr-next" onClick={() => go(1)} aria-label="Next photos">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </section>
  )
}
