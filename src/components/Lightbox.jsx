import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Native <dialog>-based lightbox. Keyboard: Esc closes, ← / → move.
// No text under the photo (its description stays in the alt text).
// Backdrop click closes. Touch swipe left/right moves.
// `className` adds extra classes to the dialog (Portfolio passes one that
// turns on its open + photo-change animation).
//
// Optional shared-element zoom (Portfolio showcase wall):
// - `zoom` = { rect, src }: the photo grows out of that on-screen rect
//   (the tile it was opened from) into full view, using transform +
//   clip-path only. Items may carry `ratio` (width / height) and
//   `placeholder` (an already-loaded smaller copy shown until the full
//   image arrives), so the final size is known before it loads.
// - `getReturnRect(index)`: on close, the photo shrinks back into that rect
//   if it returns one (else it simply fades).
// Without these props the viewer behaves exactly as before.

const EASE_ZOOM = 'cubic-bezier(0.22, 1, 0.36, 1)'
const EASE_BACK = 'cubic-bezier(0.5, 0, 0.2, 1)'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Size the photo takes in the viewer (matches .lightbox-img's max sizes).
function fitBox(ratio) {
  const maxW = Math.min(window.innerWidth - 32, 1400)
  const maxH = window.innerHeight - 160
  let w = maxW
  let h = w / ratio
  if (h > maxH) { h = maxH; w = h * ratio }
  return { width: Math.round(w), height: Math.round(h) }
}

// Transform + clip that make the full photo look exactly like `tile`
// (a cover-cropped rect) when it is really laid out at `full`.
function fromTile(tile, full) {
  const k = Math.max(tile.width / full.width, tile.height / full.height)
  const ix = Math.max(0, (full.width - tile.width / k) / 2)
  const iy = Math.max(0, (full.height - tile.height / k) / 2)
  const dx = tile.left + tile.width / 2 - (full.left + full.width / 2)
  const dy = tile.top + tile.height / 2 - (full.top + full.height / 2)
  return {
    transform: `translate(${dx}px, ${dy}px) scale(${k})`,
    clipPath: `inset(${iy}px ${ix}px round ${(4 / k).toFixed(2)}px)`,
  }
}

export default function Lightbox({ items, startIndex = 0, onClose, className = '', zoom = null, getReturnRect = null }) {
  const dialogRef = useRef(null)
  const imgRef = useRef(null)
  const touchStartX = useRef(null)
  const closingRef = useRef(false)
  const [index, setIndex] = useState(startIndex)

  const current = items[index]
  const canPrev = items.length > 1
  const canNext = items.length > 1

  const prev = () => setIndex((i) => (i - 1 + items.length) % items.length)
  const next = () => setIndex((i) => (i + 1) % items.length)

  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  // Animated close (zoom mode); otherwise close straight away.
  const requestClose = () => {
    if (closingRef.current) return
    const dlg = dialogRef.current
    const img = imgRef.current
    if (!zoom || !dlg || !img || reducedMotion()) { onCloseRef.current(); return }
    closingRef.current = true
    const full = img.getBoundingClientRect()
    const back = getReturnRect ? getReturnRect(index) : null
    const done = () => onCloseRef.current()
    const anim = back && full.width
      ? img.animate([{ transform: 'none', clipPath: 'inset(0px 0px round 6px)' }, fromTile(back, full)], { duration: 480, easing: EASE_BACK, fill: 'forwards' })
      : img.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.96)' }], { duration: 220, easing: 'ease-out', fill: 'forwards' })
    dlg.querySelectorAll('.lightbox-close, .lightbox-nav').forEach((el) => {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })
    })
    try { dlg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards', pseudoElement: '::backdrop' }) } catch { /* no pseudo support */ }
    anim.finished.then(done, done)
  }
  const requestCloseRef = useRef(requestClose)
  requestCloseRef.current = requestClose

  useLayoutEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (!dlg.open) dlg.showModal()
    const onNativeClose = () => onCloseRef.current()
    // Escape: run the zoom-back first (zoom mode only).
    const onCancel = (e) => { if (zoom) { e.preventDefault(); requestCloseRef.current() } }
    dlg.addEventListener('close', onNativeClose)
    dlg.addEventListener('cancel', onCancel)
    return () => {
      dlg.removeEventListener('close', onNativeClose)
      dlg.removeEventListener('cancel', onCancel)
    }
    // Set up once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Zoom in from the tile (once, on open).
  useLayoutEffect(() => {
    const img = imgRef.current
    const dlg = dialogRef.current
    if (!zoom || !img || !dlg || reducedMotion()) return
    const full = img.getBoundingClientRect()
    if (!full.width || !zoom.rect?.width) return
    img.animate([fromTile(zoom.rect, full), { transform: 'none', clipPath: 'inset(0px 0px round 6px)' }], { duration: 620, easing: EASE_ZOOM })
    try { dlg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out', pseudoElement: '::backdrop' }) } catch { /* no pseudo support */ }
    dlg.querySelectorAll('.lightbox-close, .lightbox-nav').forEach((el) => {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 260, easing: 'ease-out', fill: 'backwards' })
    })
    // Once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); next() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length])

  function handleBackdrop(e) {
    if (e.target === dialogRef.current) requestClose()
  }

  function onTouchStart(e) { touchStartX.current = e.touches[0].clientX }
  function onTouchEnd(e) {
    if (touchStartX.current == null) return
    const dx = e.changedTouches[0].clientX - touchStartX.current
    if (Math.abs(dx) > 40) {
      if (dx < 0) next(); else prev()
    }
    touchStartX.current = null
  }

  if (!current) return null

  // Zoom mode: a fixed size (known before the image loads) and the smaller
  // copy underneath until the full one arrives.
  const sized = zoom && current.ratio ? fitBox(current.ratio) : null
  const imgStyle = sized
    ? {
        width: `${sized.width}px`,
        height: `${sized.height}px`,
        backgroundImage: current.placeholder ? `url("${current.placeholder}")` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : undefined

  return (
    <dialog
      ref={dialogRef}
      className={`lightbox${className ? ` ${className}` : ''}`}
      onClick={handleBackdrop}
      aria-label="Photo viewer"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <button type="button" className="lightbox-close" onClick={() => requestClose()} aria-label="Close">×</button>

      {canPrev && (
        <button type="button" className="lightbox-nav lightbox-nav--prev" onClick={prev} aria-label="Previous photo">‹</button>
      )}

      <figure className="lightbox-figure">
        <img ref={imgRef} key={current.src} src={current.src} alt={current.alt || ''} className="lightbox-img" style={imgStyle} />
      </figure>

      {canNext && (
        <button type="button" className="lightbox-nav lightbox-nav--next" onClick={next} aria-label="Next photo">›</button>
      )}
    </dialog>
  )
}
