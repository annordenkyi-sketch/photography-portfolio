import { useEffect, useRef, useState } from 'react'
import { SHOWCASE } from '../../data/portfolioShowcase.js'
import { revealLine, reducedMotion } from './clipReveal.js'
import './LineReveal.css'

// A heading that reveals line by line the first time it scrolls into view
// (clip reveal; a fade with reduced motion). The words are laid out first,
// grouped into the lines the browser actually made, then each line rises
// out of its clip a little after the one above (SHOWCASE.reveal.lineStaggerMs).
// Plays once; screen readers get the plain text.
//   <LineReveal as="h2" id="…" className="…">Like what you see?</LineReveal>
export default function LineReveal({ as: Tag = 'h2', children, className = '', ...rest }) {
  const text = String(children)
  const words = text.split(/\s+/).filter(Boolean)
  const ref = useRef(null)
  const [lines, setLines] = useState(null) // [[word, …], …] once measured
  const played = useRef(false)
  const [done, setDone] = useState(() => typeof IntersectionObserver === 'undefined')

  // Group the words into the lines the browser made (re-done on resize).
  // Measured just after the page has painted (not during the first render),
  // so it never forces an extra layout of the whole page at load.
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    let lastW = 0
    let raf = 0
    const measure = () => {
      const spans = [...el.querySelectorAll('.lr-word')]
      if (!spans.length) return
      const out = []
      let top = null
      spans.forEach((s, i) => {
        if (top === null || Math.abs(s.offsetTop - top) > 2) { out.push([]); top = s.offsetTop }
        out[out.length - 1].push(words[i])
      })
      setLines(out)
    }
    if (!lines) raf = requestAnimationFrame(() => { raf = requestAnimationFrame(measure) })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      if (!lastW) { lastW = w; return }
      if (Math.abs(w - lastW) < 1) return
      lastW = w
      setLines(null) // lay the words out again, then re-group
    }) : null
    ro?.observe(el)
    return () => { cancelAnimationFrame(raf); ro?.disconnect() }
  }, [lines, text]) // eslint-disable-line react-hooks/exhaustive-deps

  // First time in view: the lines reveal one after another.
  useEffect(() => {
    const el = ref.current
    if (!el || played.current || !lines) return undefined
    if (typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || played.current) return
      played.current = true
      io.disconnect()
      const step = reducedMotion() ? 0 : SHOWCASE.reveal.lineStaggerMs
      el.querySelectorAll('.lr-line').forEach((line, k) => revealLine(line, k * step))
      setDone(true)
    }, { threshold: 0.6 })
    io.observe(el)
    return () => io.disconnect()
  }, [lines])

  return (
    <Tag ref={ref} className={`lr${done ? '' : ' is-pending'}${className ? ` ${className}` : ''}`} {...rest}>
      {lines
        ? lines.map((ws, k) => (
          <span key={k} className="lr-line">{ws.join(' ')}{k < lines.length - 1 ? ' ' : ''}</span>
        ))
        : words.map((w, i) => (
          <span key={i} className="lr-word">{w}{i < words.length - 1 ? ' ' : ''}</span>
        ))}
    </Tag>
  )
}
