import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { homeContent } from '../data/homeContent.js'
import { useStudioProfile } from '../hooks/useStudioProfile.js'
import { realContact } from '../services/studioProfileService.js'
import { listPublicPhotos, resolveThumbUrl } from '../services/portfolioService.js'
import ThemeToggle from './ThemeToggle.jsx'
import Button from './ui/Button.jsx'
import './SiteFooter.css'

// The one footer for the whole product: a frosted-glass panel over a
// dimmed Portfolio photo with soft amber glows. Change it here and every
// footer changes.
//   variant="public" (default): Home, Portfolio, Packages. Brand, quick
//     links, contact, social icons (only the ones set in Admin → Settings),
//     "Book now", then © · theme toggle · Back to top.
//   variant="admin": a slim one-line bar at the end of the admin content.
// Background reveal (public only): the footer sits under the page content
// (position: sticky, bottom: 0) and the content lifts off it like a curtain
// at the end of the page; the photo, the glass and the columns rise in with
// the scroll (CSS scroll-driven animations, SiteFooter.css). It switches to
// a plain footer when it is taller than the screen or with reduced motion.
// Pages wrap <main> and this footer in <div className="sf-stage"> so the
// pinned footer stays within the page content and never shows over the hero.
// The Contact page has no footer on purpose. Render the public footer
// outside <main> so it is the page's single contentinfo landmark. "Back to
// top" targets an element with id="top" on the page.
const VERSION = import.meta.env.VITE_APP_VERSION || '0.0.0'

export default function SiteFooter({ variant = 'public' }) {
  const profile = useStudioProfile()
  const studioName = profile.name || '[STUDIO NAME]'
  const ref = useRef(null)
  const photo = useBackdropPhoto()
  const reveal = useReveal(ref, variant === 'public')
  const inView = useRiseIn(ref)
  // Covered by the page (reveal): bring it into view when a link gets focus.
  const onFocus = () => {
    const el = ref.current
    const main = el?.parentElement?.querySelector(':scope > main')
    if (!reveal || !main) return
    if (main.getBoundingClientRect().bottom > el.getBoundingClientRect().top + 1) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    }
  }
  // The scroll-in fade (IntersectionObserver) is for the plain footer; the
  // reveal has its own scroll-linked entrance.
  const anim = inView.anim && !reveal
  const cls = ['site-footer', `site-footer--${variant}`, reveal && 'site-footer--reveal', anim && 'sf-anim', anim && inView.shown && 'is-in'].filter(Boolean).join(' ')

  return (
    <footer ref={ref} className={cls} onFocus={onFocus}>
      <div className="sf-backdrop" aria-hidden="true">
        <div className="sf-backdrop-layer">
          {photo && <img src={photo} alt="" loading="lazy" decoding="async" />}
        </div>
      </div>
      <div className="sf-panel">
        {variant === 'admin'
          ? <p className="sf-admin-line">{studioName} · Demo data · v{VERSION}</p>
          : <PublicContent profile={profile} studioName={studioName} />}
      </div>
    </footer>
  )
}

function PublicContent({ profile, studioName }) {
  // Contact details to show (realContact): the phone always, the email
  // only once a real one is set, WhatsApp only when a number is set.
  const { phone, email, whatsapp } = realContact(profile)
  const [emailUser, emailDomain] = email.split('@')
  const igHandle = stripAt(profile.instagram)
  const tiktokHandle = stripAt(profile.tiktok)
  const waDigits = whatsapp.replace(/[^\d]/g, '')
  const socials = [
    igHandle && { label: 'Instagram', href: `https://instagram.com/${igHandle}`, Icon: InstagramIcon },
    waDigits && { label: 'WhatsApp', href: `https://wa.me/${waDigits}`, Icon: WhatsAppIcon },
    tiktokHandle && { label: 'TikTok', href: `https://tiktok.com/@${tiktokHandle}`, Icon: TikTokIcon },
  ].filter(Boolean)

  return (
    <>
      <div className={`sf-grid${socials.length ? ' sf-grid--social' : ''}`}>
        <div className="sf-brand" style={{ '--i': 0 }}>
          <Link to="/home" className="sf-brand-name">
            <span className="sf-brand-mark" aria-hidden="true">✦</span>
            <span>{studioName}</span>
          </Link>
          <p className="sf-brand-line">{homeContent.hero.eyebrow}</p>
          <Button to="/packages" skin="sf-book">Book now</Button>
        </div>

        <nav className="sf-col sf-links" aria-label="Footer" style={{ '--i': 1 }}>
          <h2 className="sf-title">Quick links</h2>
          <ul className="sf-list">
            <li><Link to="/home">Home</Link></li>
            <li><Link to="/portfolio">Portfolio</Link></li>
            <li><Link to="/packages">Packages</Link></li>
            <li><Link to="/contact">Contact</Link></li>
          </ul>
        </nav>

        {(phone || email || profile.address) && (
          <div className="sf-col" style={{ '--i': 2 }}>
            <h2 className="sf-title">Contact</h2>
            {/* <address> = the studio's contact details (MDN). */}
            <address className="sf-list sf-contact">
              {phone && <a href={`tel:${phone.replace(/\s+/g, '')}`}>{phone}</a>}
              {/* <wbr> lets a long address wrap after the @, not mid-word */}
              {email && <a href={`mailto:${email}`}>{emailUser}<wbr />@{emailDomain}</a>}
              {profile.address && <span>{profile.address}</span>}
            </address>
          </div>
        )}

        {socials.length > 0 && (
          <div className="sf-col" style={{ '--i': 3 }}>
            <h2 className="sf-title">Follow us</h2>
            <ul className="sf-social" aria-label="Social links">
              {socials.map(({ label, href, Icon }) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} (opens in a new tab)`}>
                    <Icon />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="sf-bottom" style={{ '--i': 4 }}>
        <p className="sf-copy">© {new Date().getFullYear()} {studioName}. All rights reserved.</p>
        <div className="sf-bottom-actions">
          <ThemeToggle className="sf-theme" />
          <a href="#top" className="sf-top">Back to top <span aria-hidden="true">↑</span></a>
        </div>
      </div>
    </>
  )
}

// First public Portfolio photo (thumbnail) for the glass to blur; none if
// every photo is hidden. Object URLs from uploads are revoked on unmount.
function useBackdropPhoto() {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let live = true
    let made = null
    const first = listPublicPhotos()[0]
    if (first) {
      resolveThumbUrl(first).then((u) => {
        if (u?.startsWith('blob:')) made = u
        if (live) setUrl(u)
        else if (made) URL.revokeObjectURL(made)
      }).catch(() => {})
    }
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [])
  return url
}

// Reveal on/off, decided before paint and kept up to date: on for the
// public footer when it fits on the screen and motion is allowed. The
// footer's height goes to --sf-h (the length of the scroll-linked
// entrance). Switching never changes the page height (sticky stays in
// flow), so it can't make the page jump.
function useReveal(ref, allowed) {
  const [on, setOn] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !allowed) return undefined
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      const h = el.offsetHeight
      el.style.setProperty('--sf-h', `${h}px`)
      setOn(!rm.matches && h > 0 && h <= window.innerHeight)
    }
    update()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    ro?.observe(el)
    window.addEventListener('resize', update)
    rm.addEventListener?.('change', update)
    return () => { ro?.disconnect(); window.removeEventListener('resize', update); rm.removeEventListener?.('change', update) }
  }, [ref, allowed])
  return on
}

// Fade and rise once when the footer scrolls into view. The hiding class
// is only added by JS, so without JS (or IntersectionObserver) the footer
// simply shows. Reduced motion is handled in the CSS.
function useRiseIn(ref) {
  const [state, setState] = useState(() => ({ anim: typeof IntersectionObserver !== 'undefined', shown: false }))
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setState({ anim: true, shown: true }); io.disconnect() }
    }, { rootMargin: '0px 0px -8% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return state
}

function stripAt(handle) { return (handle || '').replace(/^@/, '') }

function Svg({ children }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}
function InstagramIcon() {
  return (
    <Svg>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
    </Svg>
  )
}
function TikTokIcon() {
  return (
    <Svg>
      <path d="M9 11.5a4.5 4.5 0 1 0 4.5 4.5V3h2.5a4.5 4.5 0 0 0 4.5 4.5" />
    </Svg>
  )
}
function WhatsAppIcon() {
  return (
    <Svg>
      <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.2A8.5 8.5 0 1 1 21 11.5Z" />
      <path d="M8.5 9.5c0 4 3 7 7 7M8.5 9.5c.5-.5 1.5-1 2-.5l1 1.5-1 1a5 5 0 0 0 3 3l1-1 1.5 1c.5.5 0 1.5-.5 2" />
    </Svg>
  )
}
