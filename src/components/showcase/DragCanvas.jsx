import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { SHOWCASE } from '../../data/portfolioShowcase.js'
import { revealPhoto, staggerDelay, whenLoaded } from './clipReveal.js'
import { setWallMoving } from './wallMotion.js'

// Endless, draggable photo wall (Portfolio showcase mode).
//
// How it stays fast:
// - The wall is an endless plane tiled with one "block" of 12 slots in
//   mixed sizes and gaps (a curated wall, not a grid). Which photo sits in
//   a slot is worked out from the block's coordinates, so the same spot
//   always shows the same photo: the wrap is seamless in every direction,
//   and a category with only a few photos is repeated in a shuffled order
//   in different sizes.
// - Only a fixed pool of tiles exists in the page (SHOWCASE.drag
//   poolSizeDesktop / poolSizePhone, picked from the screen size).
//   Each frame the loop finds the slots inside the view (plus a margin) and
//   hands them pool tiles, recycling the ones that left. No React renders
//   while dragging.
// - The whole field moves with one translate3d on a single layer; one
//   outer layer tilts slightly with the drag speed. Each tile is its own
//   GPU layer, so its depth scale (smaller towards the edges) is cheap.
// - Images: a tile gets its photo (responsive WebP srcset, async decode)
//   when the loop brings it near the view, not via native lazy-loading.
//   Tiles on screen load first (high priority); tiles in the margin load a
//   moment later at low priority. A tiny blurred preview shows until the
//   photo fades in; if it fails, a fallback tile shows its title.
// - Which photo sits where comes from a lattice over the whole wall, so the
//   same photo is never next to itself (for 5+ photos) and small categories
//   repeat in a shuffled pattern.
// - Position and speed live in a ref. The requestAnimationFrame loop runs
//   only while something moves, and pauses when the tab is hidden or the
//   wall is scrolled off screen. Everything is cleaned up on unmount (the
//   page re-mounts the wall per category).
// - A press that moves less than SHOWCASE.drag.tapSlop px is a tap and
//   opens the photo; anything more is a drag.
// - Keyboard: the wall is focusable; arrow keys pan, Enter / Space opens
//   the photo nearest the centre. The page offers a grid view too.
// - Hover (mouse / trackpad only): the photo under the pointer lifts and
//   scales a little with a soft shadow, the others dim, and the photo
//   shifts a few px with the pointer (CSS transitions on transform and
//   opacity; no loop while just hovering). No drag button or label.
// - Touch: `touch-action: none` on the wall, so a finger drags the photos
//   instead of scrolling the page; a tap opens the photo.

// One block of the wall at full size (px). Slot frames have fixed sizes
// (4:5, 3:2, 1:1 shapes); photos fill them with object-fit: cover, so
// nothing collapses or shifts while loading.
const BLOCK = { w: 1500, h: 1200 }
const SLOTS = [
  { x: 40, y: 40, w: 320, h: 400 },
  { x: 420, y: 110, w: 420, h: 280 },
  { x: 900, y: 40, w: 300, h: 300 },
  { x: 1260, y: 120, w: 200, h: 250 },
  { x: 100, y: 500, w: 260, h: 260 },
  { x: 420, y: 450, w: 300, h: 375 },
  { x: 780, y: 400, w: 420, h: 280 },
  { x: 1260, y: 430, w: 200, h: 250 },
  { x: 40, y: 820, w: 360, h: 240 },
  { x: 460, y: 885, w: 260, h: 260 },
  { x: 780, y: 740, w: 300, h: 375 },
  { x: 1140, y: 740, w: 320, h: 400 },
]
const SRC_WIDTHS = [320, 480, 720, 960]

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// The 12 slots of a block sit in 4 columns × 3 rows; on the whole wall a
// slot is at column gx = bx * 4 + col, row gy = by * 3 + row.
const SLOT_COLS = 4
const SLOT_ROWS = 3

// Photo order for a wall: a shuffled order (seeded by the photos, so it is
// stable) and a row step b. Photo at (gx, gy) = order[(gx + b * gy) mod n].
// Neighbours differ by 1, b, b + 1 or b - 1 (mod n); b is picked so none of
// those is 0, so the same photo never touches itself when n >= 5.
function makeLattice(photos) {
  const n = photos.length
  let seed = 2166136261
  for (const p of photos) for (const ch of String(p.id || '')) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  const order = photos.map((_, i) => i)
  for (let i = n - 1; i > 0; i -= 1) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822507) ^ Math.imul(seed ^ (seed >>> 13), 3266489909)
    const j = (seed >>> 0) % (i + 1)
    const tmp = order[i]; order[i] = order[j]; order[j] = tmp
  }
  let b = Math.max(2, Math.round(Math.sqrt(n) * 1.33))
  const ok = (k) => n < 5 || [k % n, (k + 1) % n, (k - 1 + n) % n].every((v) => v !== 0)
  for (let tries = 0; tries < n && !ok(b); tries += 1) b += 1
  return { n, order, b }
}
const mod = (a, n) => ((a % n) + n) % n
function photoAt(lat, bx, by, i) {
  if (lat.n <= 1) return 0
  const gx = bx * SLOT_COLS + (i % SLOT_COLS)
  const gy = by * SLOT_ROWS + Math.floor(i / SLOT_COLS)
  return lat.order[mod(gx + lat.b * gy, lat.n)]
}

export default function DragCanvas({ photos, label, srcFor, onOpen, entrance = 'stagger', apiRef, onFirstScreen }) {
  const onFirstScreenRef = useRef(onFirstScreen)
  onFirstScreenRef.current = onFirstScreen
  // Under the intro the off-screen photos wait until the first-screen ones
  // have arrived, so they don't share the connection with them.
  const waitingRef = useRef(entrance === 'wait')
  useEffect(() => { waitingRef.current = entrance === 'wait' }, [entrance])
  const hintId = useId()
  // Reduced motion: no tilt or depth scaling, and a short glide.
  const [D] = useState(() => {
    const drag = SHOWCASE.drag
    const phone = typeof window !== 'undefined' && window.matchMedia(`(max-width: ${drag.phoneMaxWidth}px)`).matches
    const base = phone ? { ...drag, density: drag.densityPhone, depthScale: drag.depthScalePhone, phone: true } : drag
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    return reduced ? { ...base, friction: 0.8, tiltPerSpeed: 0, depthScale: 0, reduced: true } : base
  })
  // Hover effects only where a pointer can hover (not touch screens).
  const [hoverable] = useState(() => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  // How many tiles live in the page: more on wider screens.
  const [poolSize] = useState(() => (D.phone ? D.poolSizePhone : D.poolSizeDesktop))
  const wrapRef = useRef(null)
  const stageRef = useRef(null)
  const fieldRef = useRef(null)
  const poolRef = useRef([]) // { el, frame, img, fb, key, photo, cx, cy, w, h }
  const ratiosRef = useRef(new Map()) // photo index -> natural width / height
  const photosRef = useRef(photos)
  photosRef.current = photos
  const latticeRef = useRef(null)
  if (!latticeRef.current || latticeRef.current.photos !== photos) latticeRef.current = { photos, ...makeLattice(photos) }
  const srcForRef = useRef(srcFor)
  srcForRef.current = srcFor
  const m = useRef({
    ox: 0, oy: 0, vx: 0, vy: 0, tvx: 0, tvy: 0,
    down: false, dragging: false, moved: 0,
    downX: 0, downY: 0, lastX: 0, lastY: 0, lastT: 0, downTile: null,
    raf: 0, running: false, last: 0, placed: false, offscreen: false,
    geo: null, assigned: new Map(), warned: new Set(), idle: 0,
    hover: null, hoverRect: null, hoverRaf: 0, hx: 0, hy: 0,
  }).current

  // ---- Give a pool tile a slot (and its photo) ----
  const assign = (t, key, cell) => {
    const p = photosRef.current[cell.photo]
    t.key = key
    t.photo = cell.photo
    t.cx = cell.cx; t.cy = cell.cy
    if (t.w !== cell.w || t.h !== cell.h) {
      t.el.style.width = `${cell.w}px`
      t.el.style.height = `${cell.h}px`
      t.w = cell.w; t.h = cell.h
    }
    t.el.dataset.photo = String(cell.photo)
    t.el.classList.add('is-on')
    // Tiny blurred preview until the photo itself has loaded.
    const blur = p ? srcForRef.current(p, D.blurPx) : ''
    if (t.blurSrc !== blur) { t.blurSrc = blur; t.blur.style.backgroundImage = blur ? `url("${blur}")` : '' }
    // Off screen (in the margin): load a moment later, at low priority. A
    // recycled tile shows the blurred preview, not its previous photo.
    if (!cell.inView) {
      if (t.img.dataset.want !== srcOf(cell)) t.frame.classList.remove('is-loaded', 'is-failed')
      t.pending = cell
      queueIdle()
      return
    }
    t.pending = null
    loadPhoto(t, cell, 'high')
  }
  // Best-fitting width of the tile's photo for this screen.
  const srcOf = (cell) => {
    const p = photosRef.current[cell.photo]
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const best = SRC_WIDTHS.find((sw) => sw >= cell.w * dpr) || SRC_WIDTHS[SRC_WIDTHS.length - 1]
    return p ? srcForRef.current(p, best) : ''
  }
  const loadPhoto = (t, cell, priority) => {
    const p = photosRef.current[cell.photo]
    t.img.fetchPriority = priority
    const src = srcOf(cell)
    if (t.img.dataset.want !== src) {
      t.frame.classList.remove('is-loaded', 'is-failed')
      t.img.dataset.want = src
      const urls = p ? SRC_WIDTHS.map((sw) => srcForRef.current(p, sw)) : []
      const resizable = new Set(urls).size > 1
      if (resizable) {
        t.img.sizes = `${Math.round(cell.w)}px`
        t.img.srcset = SRC_WIDTHS.map((sw, i) => `${urls[i]} ${sw}w`).join(', ')
      } else {
        t.img.removeAttribute('srcset')
        t.img.removeAttribute('sizes')
      }
      t.img.alt = p ? p.alt : ''
      t.fb.textContent = p ? (p.title || p.category || 'Photo') : ''
      t.img.src = src
      if (t.img.complete && t.img.naturalWidth) t.frame.classList.add('is-loaded')
    }
  }
  // Load the photos of tiles waiting in the margin, a few at a time.
  const queueIdle = () => {
    if (m.idle) return
    m.idle = window.setTimeout(() => {
      m.idle = 0
      // Still being dragged or thrown fast: wait, so decoding photos off
      // screen doesn't cost frames; tiles that come into view load at once.
      if (m.dragging || Math.abs(m.vx) + Math.abs(m.vy) > 4) { queueIdle(); return }
      const crit = m.critical || []
      if (waitingRef.current && crit.some((t) => !t.frame.classList.contains('is-loaded') && !t.frame.classList.contains('is-failed'))) { queueIdle(); return }
      for (const t of poolRef.current) {
        if (t.key && t.pending) { const c = t.pending; t.pending = null; loadPhoto(t, c, 'low') }
      }
    }, D.idleLoadMs)
  }
  const release = (t) => {
    if (m.hover === t) clearHover()
    t.pending = null
    t.key = null
    t.el.classList.remove('is-on')
  }

  // ---- Hover (mouse / trackpad only): the photo under the pointer lifts,
  // the others dim; the photo shifts a few px with the pointer. Classes and
  // one transform on one image, written at most once per frame — no React
  // state, no per-frame loop while just hovering.
  const clearHover = () => {
    const t = m.hover
    if (!t) return
    t.el.classList.remove('is-hover')
    t.img.style.transform = ''
    m.hover = null
    wrapRef.current?.classList.remove('has-hover')
  }
  const setHover = (t) => {
    if (m.hover === t) return
    clearHover()
    if (!t) return
    m.hover = t
    m.hoverRect = t.frame.getBoundingClientRect()
    t.el.classList.add('is-hover')
    wrapRef.current?.classList.add('has-hover')
  }
  const moveHover = (x, y) => {
    m.hx = x; m.hy = y
    if (m.hoverRaf) return
    m.hoverRaf = requestAnimationFrame(() => {
      m.hoverRaf = 0
      const t = m.hover
      const r = m.hoverRect
      if (!t || !r) return
      const px = ((m.hx - (r.left + r.width / 2)) / r.width) * D.hoverParallax * 2
      const py = ((m.hy - (r.top + r.height / 2)) / r.height) * D.hoverParallax * 2
      t.img.style.transform = `translate3d(${(-px).toFixed(2)}px, ${(-py).toFixed(2)}px, 0) scale(1.08)`
    })
  }

  // ---- Draw one frame: place slots in view on pool tiles ----
  const apply = () => {
    const g = m.geo
    const field = fieldRef.current
    if (!g || !field) return
    field.style.transform = `translate3d(${m.ox.toFixed(2)}px, ${m.oy.toFixed(2)}px, 0)`
    const stage = stageRef.current
    if (stage) {
      const rx = clamp(-m.tvy * D.tiltPerSpeed, -D.maxTilt, D.maxTilt)
      const ry = clamp(m.tvx * D.tiltPerSpeed, -D.maxTilt, D.maxTilt)
      stage.style.transform = Math.abs(rx) + Math.abs(ry) > 0.01 ? `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)` : ''
    }
    // Slots in view (world coords), nearest the centre first.
    const lat = latticeRef.current
    const Mx = Math.max(D.marginPx, g.vw * D.marginScreens)
    const My = Math.max(D.marginPx, g.vh * D.marginScreens)
    const x0 = -m.ox - Mx; const x1 = -m.ox + g.vw + Mx
    const y0 = -m.oy - My; const y1 = -m.oy + g.vh + My
    const vx0 = -m.ox; const vx1 = -m.ox + g.vw; const vy0 = -m.oy; const vy1 = -m.oy + g.vh
    const ccx = -m.ox + g.vw / 2; const ccy = -m.oy + g.vh / 2
    const cells = []
    for (let by = Math.floor(y0 / g.H); by <= Math.floor(y1 / g.H); by += 1) {
      for (let bx = Math.floor(x0 / g.W); bx <= Math.floor(x1 / g.W); bx += 1) {
        for (let i = 0; i < SLOTS.length; i += 1) {
          const s = SLOTS[i]
          const wx = bx * g.W + s.x * g.scale
          const wy = by * g.H + s.y * g.scale
          const w = s.w * g.scale
          const h = s.h * g.scale
          if (wx + w < x0 || wx > x1 || wy + h < y0 || wy > y1) continue
          const cx = wx + w / 2; const cy = wy + h / 2
          const inView = wx + w > vx0 && wx < vx1 && wy + h > vy0 && wy < vy1
          cells.push({ key: `${bx},${by},${i}`, cx, cy, w, h, inView, photo: photoAt(lat, bx, by, i), d: Math.hypot(cx - ccx, cy - ccy) })
        }
      }
    }
    cells.sort((a, b) => a.d - b.d)
    const keep = new Set(cells.slice(0, poolRef.current.length).map((c) => c.key))
    // Recycle tiles whose slot left the view.
    const free = []
    for (const t of poolRef.current) {
      if (t.key && !keep.has(t.key)) { m.assigned.delete(t.key); release(t) }
      if (!t.key) free.push(t)
    }
    const maxD = Math.hypot(g.vw / 2, g.vh / 2) * 1.15
    for (const c of cells) {
      if (!keep.has(c.key)) continue
      let t = m.assigned.get(c.key)
      if (!t) {
        t = free.pop()
        if (!t) continue
        m.assigned.set(c.key, t)
        assign(t, c.key, c)
      } else if (t.pending && c.inView) {
        // Came into view before its turn: load it now.
        t.pending = null
        loadPhoto(t, c, 'high')
      }
      // Only tiles on screen need their depth scale refreshed each frame;
      // a tile in the margin keeps its last transform until it comes in.
      if ((!c.inView || !D.depthScale) && t.tfKey === c.key) continue
      const sc = 1 - D.depthScale * Math.min(1, c.d / maxD) ** 2
      const tf = `translate3d(${(c.cx - c.w / 2).toFixed(1)}px, ${(c.cy - c.h / 2).toFixed(1)}px, 0) scale(${sc.toFixed(3)})`
      if (t.tf !== tf) { t.el.style.transform = tf; t.tf = tf; t.tfKey = c.key }
    }
  }

  const loop = (now) => {
    const f = m.last ? Math.min(3, (now - m.last) / 16.67) : 1
    m.last = now
    if (m.dragging) {
      // Holding still while dragging: the tilt eases back.
      const k = Math.pow(0.82, f)
      m.vx *= k; m.vy *= k
    } else if (Math.abs(m.vx) > 0.02 || Math.abs(m.vy) > 0.02) {
      m.ox += m.vx * f
      m.oy += m.vy * f
      const k = Math.pow(D.friction, f)
      m.vx *= k; m.vy *= k
    } else {
      m.vx = 0; m.vy = 0
    }
    m.tvx += (m.vx - m.tvx) * Math.min(1, 0.16 * f)
    m.tvy += (m.vy - m.tvy) * Math.min(1, 0.16 * f)
    apply()
    const busy = m.dragging || Math.abs(m.vx) > 0.02 || Math.abs(m.vy) > 0.02
      || Math.abs(m.tvx) > 0.01 || Math.abs(m.tvy) > 0.01
    if (busy && !document.hidden && !m.offscreen) {
      m.raf = requestAnimationFrame(loop)
    } else {
      m.running = false
      m.last = 0
      setWallMoving(false)
    }
  }
  const kick = () => {
    if (m.running || document.hidden || m.offscreen) return
    m.running = true
    setWallMoving(true)
    m.raf = requestAnimationFrame(loop)
  }
  const stop = () => {
    cancelAnimationFrame(m.raf)
    setWallMoving(false)
    m.running = false
    m.last = 0
  }

  // ---- Set up once: pool, size, image events, visibility, cleanup ----
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const field = fieldRef.current
    if (!wrap || !field) return undefined
    const cleanups = []
    poolRef.current = [...field.querySelectorAll('.dc-tile')].map((el) => {
      const t = { el, frame: el.firstElementChild, img: el.querySelector('img'), blur: el.querySelector('.dc-blur'), blurSrc: '', pending: null, fb: el.querySelector('.dc-fallback'), key: null, photo: -1, cx: 0, cy: 0, w: 0, h: 0 }
      const onLoad = () => {
        if (t.img.currentSrc || t.img.src) t.frame.classList.add('is-loaded')
        if (t.photo >= 0 && t.img.naturalWidth && !ratiosRef.current.has(t.photo)) {
          ratiosRef.current.set(t.photo, t.img.naturalWidth / t.img.naturalHeight)
        }
      }
      const onError = () => {
        if (!t.img.dataset.want) return
        t.frame.classList.add('is-failed')
        const url = t.img.dataset.want
        if (!m.warned.has(url)) { m.warned.add(url); console.warn('[Portfolio wall] photo failed to load:', url) }
      }
      t.img.addEventListener('load', onLoad)
      t.img.addEventListener('error', onError)
      cleanups.push(() => { t.img.removeEventListener('load', onLoad); t.img.removeEventListener('error', onError) })
      return t
    })

    const measure = () => {
      const vw = wrap.clientWidth
      const vh = wrap.clientHeight
      if (!vw || !vh) return
      const scale = clamp(vw / 1440, D.layoutScaleMin, 1) * D.density
      const old = m.geo
      m.geo = { vw, vh, scale, W: BLOCK.w * scale, H: BLOCK.h * scale }
      if (!m.placed) {
        m.ox = vw / 2 - m.geo.W / 2
        m.oy = vh / 2 - m.geo.H / 2
        m.placed = true
      }
      if (old && old.scale !== scale) {
        // Layout size changed: re-hand every slot.
        for (const t of poolRef.current) { release(t); t.w = 0; t.h = 0 }
        m.assigned.clear()
      }
      apply()
    }
    measure()
    // The first photos on screen (nearest the centre first, up to 6): the
    // Portfolio intro waits for these (and flashes some of them), so the
    // intro and the wall share the same downloads.
    if (m.geo) {
      const g = m.geo
      m.critical = poolRef.current
        .filter((t) => t.key && t.img.dataset.want)
        .map((t) => ({ t, sx: m.ox + t.cx, sy: m.oy + t.cy }))
        .filter(({ sx, sy }) => sx >= 0 && sx <= g.vw && sy >= 0 && sy <= g.vh)
        .sort((a, b) => Math.hypot(a.sx - g.vw / 2, a.sy - g.vh / 2) - Math.hypot(b.sx - g.vw / 2, b.sy - g.vh / 2))
        .slice(0, 6)
        .map(({ t }) => t)
      onFirstScreenRef.current?.(m.critical.map((t) => ({ src: t.img.getAttribute('src'), srcset: t.img.getAttribute('srcset') || '', sizes: t.img.getAttribute('sizes') || '' })))
    }
    const ro = new ResizeObserver(() => { measure() })
    ro.observe(wrap)

    // Pause while the wall is off screen or the tab is hidden.
    const io = new IntersectionObserver(([entry]) => {
      m.offscreen = !entry.isIntersecting
      if (m.offscreen) stop(); else { apply(); kick() }
    })
    io.observe(wrap)
    const onVisibility = () => { if (document.hidden) stop() }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      cleanups.forEach((fn) => fn())
      cancelAnimationFrame(m.hoverRaf)
      window.clearTimeout(m.idle); m.idle = 0
      stop()
    }
    // Once per mount (the page re-mounts the wall for each category).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The photo list changed (another category, or Admin edits): the same
  // wall stays mounted (no rebuild, so switching is instant): it goes back
  // to the centre, every slot gets its new photo (already-loaded photos come
  // straight from the cache) and the wall cross-fades in.
  const firstPhotos = useRef(true)
  useEffect(() => {
    if (firstPhotos.current) { firstPhotos.current = false; return }
    ratiosRef.current.clear()
    m.vx = 0; m.vy = 0; m.tvx = 0; m.tvy = 0
    if (m.geo) { m.ox = m.geo.vw / 2 - m.geo.W / 2; m.oy = m.geo.vh / 2 - m.geo.H / 2 }
    for (const t of poolRef.current) { release(t); delete t.img.dataset.want }
    m.assigned.clear()
    apply()
    if (!D.reduced) wrapRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHOWCASE.switchFadeMs, easing: 'ease-out' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos])

  // ---- First appearance ----
  // 'stagger': the photos on the first screen are uncovered by a clip reveal
  // (clipReveal.js; timing in SHOWCASE.reveal), from the centre outwards,
  // each once its image has loaded, over its blurred preview. Tiles that are
  // recycled while dragging never replay it. 'fade': a quick cross-fade
  // (changing category); 'wait': hidden under the intro.
  const entered = useRef(false)
  useLayoutEffect(() => {
    if (entrance === 'wait' || entered.current) return
    entered.current = true
    if (D.reduced) return
    if (entrance === 'fade') {
      wrapRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHOWCASE.switchFadeMs, easing: 'ease-out' })
      return
    }
    const g = m.geo
    if (!g) return
    const first = []
    for (const t of poolRef.current) {
      if (!t.key) continue
      const sx = m.ox + t.cx
      const sy = m.oy + t.cy
      if (sx < -t.w / 2 || sx > g.vw + t.w / 2 || sy < -t.h / 2 || sy > g.vh + t.h / 2) continue
      first.push({ t, d: Math.hypot(sx - g.vw / 2, sy - g.vh / 2) })
    }
    first.sort((a, b) => a.d - b.d)
    const t0 = performance.now()
    first.forEach(({ t }, k) => {
      const key = t.key
      t.frame.classList.add('is-revealing')
      whenLoaded(t.img, () => {
        // Recycled for another photo before it loaded: no reveal.
        if (t.key !== key) { t.frame.classList.remove('is-revealing'); return }
        const a = revealPhoto(t.img, Math.max(0, t0 + staggerDelay(k) - performance.now()))
        const done = () => t.frame.classList.remove('is-revealing')
        if (a) a.finished.then(done, done)
        else done()
      })
    })
  }, [entrance, D, m])

  // ---- For the lightbox: where a photo sits on the wall ----
  const visibleTileFor = (photo) => {
    const g = m.geo
    if (!g) return null
    let best = null
    let bestD = Infinity
    for (const t of poolRef.current) {
      if (!t.key || t.photo !== photo) continue
      const x = m.ox + t.cx
      const y = m.oy + t.cy
      if (x < 0 || x > g.vw || y < 0 || y > g.vh) continue
      const d = Math.hypot(x - g.vw / 2, y - g.vh / 2)
      if (d < bestD) { bestD = d; best = t }
    }
    return best
  }
  useImperativeHandle(apiRef, () => ({
    // Rect of the photo's tile on screen (that tile hides while the viewer
    // zooms back into it); null if it isn't visible.
    returnRectFor(photo) {
      const t = visibleTileFor(photo)
      if (!t) return null
      t.frame.style.opacity = '0'
      return t.frame.getBoundingClientRect()
    },
    ratioFor: (photo) => ratiosRef.current.get(photo) || null,
    // Share of the first-screen photos (above) that have loaded, 0–1.
    firstScreenProgress() {
      const list = m.critical || []
      if (!list.length) return 1
      return list.filter((t) => t.frame.classList.contains('is-loaded') || t.frame.classList.contains('is-failed')).length / list.length
    },
    showAll() {
      for (const t of poolRef.current) t.frame.style.opacity = ''
    },
  }))

  // ---- Pointer: drag, throw, tap ----
  const openTile = (tileEl) => {
    if (!tileEl || !tileEl.classList.contains('is-on')) return
    const frame = tileEl.firstElementChild
    const img = tileEl.querySelector('img')
    const photo = Number(tileEl.dataset.photo)
    const rect = frame.getBoundingClientRect()
    frame.style.opacity = '0'
    onOpen?.(photo, { rect, src: img.currentSrc || img.src })
  }

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    m.down = true
    m.dragging = false
    m.moved = 0
    m.downX = m.lastX = e.clientX
    m.downY = m.lastY = e.clientY
    m.lastT = e.timeStamp
    m.vx = 0; m.vy = 0
    m.downTile = e.target.closest('.dc-tile')
    try { wrapRef.current.setPointerCapture(e.pointerId) } catch { /* old browsers */ }
    kick()
  }
  const onPointerMove = (e) => {
    if (!m.down) {
      // Just hovering: no animation loop, only the hover classes.
      if (e.pointerType === 'mouse' && hoverable) {
        const el = e.target.closest('.dc-tile.is-on')
        const t = el ? poolRef.current.find((x) => x.el === el) : null
        setHover(t || null)
        if (t) moveHover(e.clientX, e.clientY)
      }
      return
    }
    {
      const dx = e.clientX - m.lastX
      const dy = e.clientY - m.lastY
      m.moved = Math.max(m.moved, Math.hypot(e.clientX - m.downX, e.clientY - m.downY))
      if (!m.dragging && m.moved > D.tapSlop) {
        m.dragging = true
        wrapRef.current.dataset.dragging = 'true'
        clearHover()
      }
      if (m.dragging) {
        m.ox += dx * D.dragFactor
        m.oy += dy * D.dragFactor
        const f = Math.max(1, e.timeStamp - m.lastT) / 16.67
        m.vx = clamp(m.vx * 0.3 + ((dx * D.dragFactor) / f) * 0.7, -D.maxSpeed, D.maxSpeed)
        m.vy = clamp(m.vy * 0.3 + ((dy * D.dragFactor) / f) * 0.7, -D.maxSpeed, D.maxSpeed)
      }
      m.lastX = e.clientX
      m.lastY = e.clientY
      m.lastT = e.timeStamp
    }
    kick()
  }
  const endPress = (e, cancelled) => {
    if (!m.down) return
    m.down = false
    try { wrapRef.current.releasePointerCapture(e.pointerId) } catch { /* not captured */ }
    if (m.dragging) {
      m.dragging = false
      delete wrapRef.current.dataset.dragging
      // Let go after holding still: no throw.
      if (e.timeStamp - m.lastT > 90) { m.vx = 0; m.vy = 0 }
    } else if (!cancelled && m.moved <= D.tapSlop) {
      openTile(m.downTile)
    }
    m.downTile = null
    kick()
  }
  const onPointerLeave = () => { if (!m.down) clearHover() }

  // ---- Keyboard: arrows pan, Enter / Space opens the centre photo ----
  const onKeyDown = (e) => {
    const step = D.keyStep
    const dirs = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
    if (dirs[e.key]) {
      e.preventDefault()
      m.vx = dirs[e.key][0]
      m.vy = dirs[e.key][1]
      kick()
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const g = m.geo
      if (!g) return
      let best = null
      let bestD = Infinity
      for (const t of poolRef.current) {
        if (!t.key) continue
        const d = Math.hypot(m.ox + t.cx - g.vw / 2, m.oy + t.cy - g.vh / 2)
        if (d < bestD) { bestD = d; best = t }
      }
      if (best) openTile(best.el)
    }
  }

  // The fixed pool of tiles; the loop fills and recycles them.
  const pool = []
  for (let i = 0; i < poolSize; i += 1) {
    pool.push(
      <div key={i} className="dc-tile">
        <div className="dc-frame">
          <span className="dc-blur" aria-hidden="true" />
          <img alt="" decoding="async" draggable="false" />
          <span className="dc-fallback" aria-hidden="true" />
        </div>
      </div>,
    )
  }

  return (
    <div
      ref={wrapRef}
      className="dc"
      data-entrance={entrance === 'wait' ? 'wait' : undefined}
      tabIndex={0}
      role="region"
      aria-roledescription="draggable photo wall"
      aria-label={`${label} photos`}
      aria-describedby={hintId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPress(e, false)}
      onPointerCancel={(e) => endPress(e, true)}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      onDragStart={(e) => e.preventDefault()}
    >
      <p id={hintId} className="sc-sr">
        Drag, or use the arrow keys, to move around the photos. Press Enter to open the photo in the middle.
      </p>
      <div ref={stageRef} className="dc-stage">
        <div ref={fieldRef} className="dc-field">{pool}</div>
      </div>
    </div>
  )
}
