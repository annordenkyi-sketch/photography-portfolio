import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as studioProfile from '../services/studioProfileService.js'
import * as contactService from '../services/contactService.js'
import { useStudioProfile } from '../hooks/useStudioProfile.js'
import { contactContent as C, PLACEHOLDERS } from '../data/contactContent.js'
import PublicNav from '../components/PublicNav.jsx'
import camPhoto1920 from '../assets/contact/hero-camera-1920.webp'
import camPhoto1280 from '../assets/contact/hero-camera-1280.webp'
import camPhoto800 from '../assets/contact/hero-camera-800.webp'

// /contact
//
// 1. Hero (dark, one screen): the camera photo with the heading above it and
//    a "Get in touch" button under it; the header sits over the photo and
//    turns solid once the hero scrolls away. No zoom, no scroll pinning.
// 2. "Get in touch" (paper, under a soft wave): intro and a "Book a package
//    instead" link, and the message form in a rounded card (on wide screens
//    it rises into the hero). A small floating card with phone / email /
//    location overlaps the form card's bottom edge. Phones: one column.
//
// Motion: the hero fades in on load. As the section scrolls into view the
// cards fade and rise (~0.7s, small stagger), and two faint amber glows
// drift slowly behind the form. Transform and opacity only;
// prefers-reduced-motion shows everything still.
//
// The form sends through contactService → Netlify Forms, which emails the
// studio; nothing is stored in the visitor's browser. If sending fails the
// visitor is told and can retry (or call). No footer on this page.

// The hero photo (Unsplash, free licence; see src/assets/contact/CREDITS.md):
// a photographer in the dark holding a camera to their eye. 1920×1280,
// stored as WebP at 800 / 1280 / 1920 wide.
const CAM_SRC = camPhoto1280
const CAM_SRCSET = `${camPhoto800} 800w, ${camPhoto1280} 1280w, ${camPhoto1920} 1920w`
const CAM_SIZES = '(max-width: 760px) 185vw, min(140vw, 150vh)'
const CAM_ALT = 'A photographer in the dark holding a camera up to their eye, the lens glowing teal and pointed straight at the viewer, with soft blue lights behind'

// Where the camera sits in that photo, as fractions of its width/height.
const CAM = {
  ratio: 1920 / 1280,
  lensX: 0.532, lensY: 0.4285, // lens centre (the backdrop's soft light sits here)
  bodyX: 0.285, bodyW: 0.41, bodyTop: 0.264, bodyBottom: 0.844, // camera + hands
}

// Two columns (and the card rising into the hero) from this width up.
const WIDE_MIN = 961

const clampN = (min, v, max) => Math.min(max, Math.max(min, v))

// Size the photo so heading, camera and button fit one screen below the
// menu bar, stacked and centred, leaving room at the bottom for the form
// card that rises into the hero on wide screens. The two gaps match the CSS
// clamp()s on .ct-hero-copy (bottom) and .ct-hero-cta (top).
function measure(section) {
  const W = section.clientWidth
  const H = section.clientHeight
  const phone = W <= 760
  const NAV = 84
  // Room kept clear at the bottom: the wave divider, plus (wide screens)
  // the form card rising into the hero.
  const overlap = W >= WIDE_MIN ? Math.round(clampN(96, H * 0.13, 140)) : 48
  const copyH = section.querySelector('.ct-hero-copy')?.offsetHeight || 120
  const ctaH = section.querySelector('.ct-hero-cta')?.offsetHeight || 48
  const gapA = clampN(16, H * 0.04, 40)
  const gapB = clampN(20, H * 0.05, 48)
  const bodyFrac = CAM.bodyBottom - CAM.bodyTop
  const room = H - NAV - overlap - copyH - gapA - gapB - ctaH - 16
  const bodyPx = Math.max(120, Math.min((phone ? 0.34 : 0.46) * H, room))
  const imgW = Math.min(((phone ? 0.84 : 0.6) * W) / CAM.bodyW, (bodyPx * CAM.ratio) / bodyFrac)
  const imgH = imgW / CAM.ratio
  const stack = copyH + gapA + bodyFrac * imgH + gapB + ctaH
  const bodyTopPx = NAV + Math.max(0, (H - NAV - overlap - stack) / 2) + copyH + gapA
  const y = bodyTopPx - CAM.bodyTop * imgH
  const x = W / 2 - (CAM.bodyX + CAM.bodyW / 2) * imgW
  return {
    overlap, x, y, imgW, imgH,
    lx: x + CAM.lensX * imgW,
    ly: y + CAM.lensY * imgH,
    top: y + CAM.bodyTop * imgH,
    bottom: y + CAM.bodyBottom * imgH,
  }
}

function applyGeometry(section, page) {
  const g = measure(section)
  const s = section.style
  s.setProperty('--cam-x', `${g.x}px`)
  s.setProperty('--cam-y', `${g.y}px`)
  s.setProperty('--cam-w', `${g.imgW}px`)
  s.setProperty('--cam-h', `${g.imgH}px`)
  s.setProperty('--lx', `${g.lx}px`)
  s.setProperty('--ly', `${g.ly}px`)
  s.setProperty('--cam-top', `${g.top}px`)
  s.setProperty('--cam-bottom', `${g.bottom}px`)
  page?.style.setProperty('--ct-overlap', `${g.overlap}px`)
}

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const SHOOT_TYPES = ['Portrait', 'Wedding', 'Graduation', 'Event', 'Maternity', 'Family', 'Other']

function todayIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Same wording as contactService's checks, plus the phone number.
function validate({ name, phone, email, message, preferredDate }) {
  const errors = {}
  if (!name.trim()) errors.name = 'Please enter your name.'
  if (!phone.trim()) errors.phone = 'Please enter your phone number.'
  else if (!/^\+?\d[\d\s()-]{7,}$/.test(phone.trim())) errors.phone = 'Please enter a valid number with country code, e.g. +233 20 123 4567.'
  // Email is optional (as in the booking form); checked only when given.
  if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Please enter a valid email address.'
  if (preferredDate && preferredDate < todayIso()) errors.preferredDate = 'Please pick a date from today onwards.'
  if (!message.trim()) errors.message = 'Please write a short message.'
  return errors
}

const FIELD_ORDER = ['name', 'phone', 'email', 'shootType', 'preferredDate', 'location', 'message']
const EMPTY = { name: '', phone: '', email: '', shootType: '', preferredDate: '', location: '', message: '' }

export default function Contact() {
  const profile = useStudioProfile()
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState({})
  const [status, setStatus] = useState('idle') // 'idle'|'submitting'|'success'|'error'

  const pageRef = useRef(null)
  const heroRef = useRef(null)
  const touchRef = useRef(null)
  const touchTitleRef = useRef(null)
  const successHeadingRef = useRef(null)
  const refocusFormRef = useRef(false)

  // Hero geometry: place the photo before first paint and on resize.
  useLayoutEffect(() => {
    const section = heroRef.current
    if (!section) return undefined
    const update = () => applyGeometry(section, pageRef.current)
    update()
    window.addEventListener('resize', update)
    // The heading's height can change once the web font arrives.
    document.fonts?.ready?.then(update).catch(() => {})
    return () => window.removeEventListener('resize', update)
  }, [])

  // Fade-and-rise as each piece of the "Get in touch" section scrolls in.
  useEffect(() => {
    const root = touchRef.current
    if (!root) return undefined
    const items = [...root.querySelectorAll('.ct-rv')]
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => el.classList.add('is-visible'))
      return undefined
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        io.unobserve(entry.target)
      })
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 })
    items.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const prev = document.title
    document.title = `Contact · ${profile.name || 'Perry Studios'}`
    return () => { document.title = prev }
  }, [profile.name])

  // Sent: move focus to the thank-you. "Send another message": back to the
  // first field.
  useEffect(() => {
    if (status === 'success') successHeadingRef.current?.focus()
    if (status === 'idle' && refocusFormRef.current) {
      refocusFormRef.current = false
      document.getElementById('contact-name')?.focus()
    }
  }, [status])

  // Phone is always shown (the built-in one is the demo number); email only
  // once a real one is set, otherwise a bracketed placeholder.
  const { email: realEmail, phone: realPhone } = studioProfile.realContact(profile)

  function goToForm(e) {
    e.preventDefault()
    const target = touchRef.current
    if (!target) return
    target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
    touchTitleRef.current?.focus({ preventScroll: true })
  }

  function handleChange(e) {
    const { name, value } = e.target
    const next = { ...values, [name]: value }
    setValues(next)
    if (touched[name] || errors[name]) {
      const msg = validate(next)[name]
      setErrors((prev) => {
        const out = { ...prev }
        if (msg) out[name] = msg
        else delete out[name]
        return out
      })
    }
  }

  function handleBlur(e) {
    const { name, value } = e.target
    // Leaving an empty field doesn't flag it; required fields are checked
    // on Send.
    if (!value.trim() && !errors[name]) return
    setTouched((t) => ({ ...t, [name]: true }))
    const msg = validate(values)[name]
    setErrors((prev) => {
      if ((prev[name] || undefined) === msg) return prev
      const out = { ...prev }
      if (msg) out[name] = msg
      else delete out[name]
      return out
    })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (status === 'submitting') return
    const local = validate(values)
    setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])))
    if (Object.keys(local).length) {
      setErrors(local)
      setStatus('idle')
      const first = FIELD_ORDER.find((f) => local[f])
      document.getElementById(`contact-${first}`)?.focus()
      return
    }
    setStatus('submitting')
    setErrors({})
    const result = await contactService.sendMessage({
      name: values.name,
      phone: values.phone,
      email: values.email,
      shootType: values.shootType,
      preferredDate: values.preferredDate,
      location: values.location,
      message: values.message,
    })
    if (result.ok) {
      setStatus('success')
      setValues(EMPTY)
      setTouched({})
    } else {
      setStatus('error')
      setErrors(result.errors || {})
    }
  }

  function sendAnother() {
    refocusFormRef.current = true
    setStatus('idle')
  }

  const control = (name, extra = {}) => ({
    id: `contact-${name}`,
    name,
    value: values[name],
    onChange: handleChange,
    onBlur: handleBlur,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `contact-${name}-err` : undefined,
    ...extra,
  })

  // One field: short label above, control, small inline error under it.
  const field = (name, label, input, { required = false, wide = false } = {}) => (
    <div className={`ct-f${wide ? ' ct-f--wide' : ''}${errors[name] ? ' has-error' : ''}`}>
      <label htmlFor={`contact-${name}`}>
        {label}
        {required
          ? <span className="ct-req" aria-hidden="true"> *</span>
          : <span className="ct-opt"> &middot; optional</span>}
      </label>
      {input}
      {errors[name] && <p id={`contact-${name}-err`} className="ct-err">{errors[name]}</p>}
    </div>
  )

  // One contact pill: round icon + text. A link when there's somewhere to
  // go, plain text otherwise (bracketed placeholders are muted).
  const pill = ({ key, label, Icon, text, href, placeholder = false }) => (
    <li key={key}>
      {href ? (
        <a className="ct-pill" href={href}>
          <span className="ct-pill-icon"><Icon /></span>
          <span><span className="ct-sr">{label}: </span>{text}</span>
        </a>
      ) : (
        <span className={`ct-pill${placeholder ? ' is-placeholder' : ''}`}>
          <span className="ct-pill-icon"><Icon /></span>
          <span><span className="ct-sr">{label}: </span>{text}</span>
        </span>
      )}
    </li>
  )

  // Floating card: phone, email, location.
  const direct = [
    realPhone && { key: 'phone', label: C.info.labels.phone, Icon: PhoneIcon, text: realPhone, href: `tel:${realPhone.replace(/\s+/g, '')}` },
    realEmail
      ? { key: 'email', label: C.info.labels.email, Icon: MailIcon, text: <>{realEmail.split('@')[0]}<wbr />@{realEmail.split('@')[1]}</>, href: `mailto:${realEmail}` }
      : { key: 'email', label: C.info.labels.email, Icon: MailIcon, text: PLACEHOLDERS.email, placeholder: true },
    profile.address && { key: 'studio', label: C.info.labels.studio, Icon: PinIcon, text: profile.address },
  ].filter(Boolean)

  return (
    <div className="xoon-shell ct-page" id="top" ref={pageRef}>
      <a href="#main" className="xoon-skip">Skip to content</a>
      {/* Start fetching the camera photo (WebP) as soon as the page renders. */}
      <link rel="preload" as="image" type="image/webp" imageSrcSet={CAM_SRCSET} imageSizes={CAM_SIZES} fetchPriority="high" />

      {/* Transparent over the photo; turns solid once the hero scrolls away. */}
      <PublicNav overHero heroRef={heroRef} />

      <main id="main">
        {/* ---------- 1. Hero ---------- */}
        <section className="ct-hero" ref={heroRef} aria-labelledby="ct-hero-title">
          <div className="ct-hero-bg" aria-hidden="true" />
          <img
            className="ct-hero-img"
            src={CAM_SRC}
            srcSet={CAM_SRCSET}
            sizes={CAM_SIZES}
            alt={CAM_ALT}
            width="1920"
            height="1280"
            fetchPriority="high"
            decoding="async"
          />
          <div className="ct-hero-copy">
            <h1 id="ct-hero-title" className="ct-in" style={{ '--ct-delay': '250ms' }}>{C.hero.title}</h1>
          </div>
          <div className="ct-hero-cta">
            <a href="#get-in-touch" className="xoon-btn ct-in" style={{ '--ct-delay': '450ms' }} onClick={goToForm}>
              {C.hero.cta}
            </a>
          </div>
        </section>

        {/* ---------- 2. Get in touch: details | form card ---------- */}
        <section
          id="get-in-touch"
          className="ct-touch"
          ref={touchRef}
          aria-labelledby="ct-touch-title"
        >
          {/* Soft wave instead of a straight edge between hero and section */}
          <svg className="ct-wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M0 70C180 112 360 118 560 86S920 10 1120 26 1360 84 1440 92V120H0Z" />
          </svg>

          <div className="ct-touch-inner">
            <div className="ct-intro">
              <p className="ct-eyebrow ct-rv" style={{ '--ct-i': 0 }}>{C.info.eyebrow}</p>
              <h2 id="ct-touch-title" className="ct-title ct-rv" style={{ '--ct-i': 1 }} ref={touchTitleRef} tabIndex={-1}>
                {C.info.title}
              </h2>
              <p className="ct-lead ct-rv" style={{ '--ct-i': 2 }}>{C.info.lead}</p>
            </div>

            <div className="ct-more">
              <p className="ct-pkg ct-rv" style={{ '--ct-i': 3 }}>
                <Link to="/packages" className="ct-pkg-link">
                  {C.info.packageLink} <span aria-hidden="true">→</span>
                </Link>
              </p>
            </div>

            <div className="ct-form-wrap">
              {/* Two faint amber glows behind the card */}
              <span className="ct-glow ct-glow--a" aria-hidden="true" />
              <span className="ct-glow ct-glow--b" aria-hidden="true" />

              <div className="ct-card ct-rv" style={{ '--ct-i': 1 }}>
                {status === 'success' ? (
                  <div className="ct-done" role="status">
                    <svg className="ct-done-icon" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M7.5 12.5l3 3 6-6.5" />
                    </svg>
                    <h2 ref={successHeadingRef} tabIndex={-1}>{C.form.sentTitle}</h2>
                    <p>
                      {C.form.sentBody}
                      {realEmail ? <> from <strong>{realEmail}</strong></> : null}.
                    </p>
                    <button type="button" className="ct-btn ct-send" onClick={sendAnother}>{C.form.sendAnother}</button>
                  </div>
                ) : (
                  <>
                    <header className="ct-card-head">
                      <h2 id="ct-form-title">{C.form.title}</h2>
                      <p>{C.form.sub}</p>
                    </header>

                    {(errors.form || status === 'error') && (
                      <p className="ct-banner" role="alert">
                        {errors.form || C.form.error}
                        {realPhone && <> You can also call <a href={`tel:${realPhone.replace(/\s+/g, '')}`}>{realPhone}</a>.</>}
                      </p>
                    )}

                    <form className="ct-form" noValidate onSubmit={handleSubmit} aria-labelledby="ct-form-title">
                      {field('name', 'Full name',
                        <input type="text" autoComplete="name" placeholder="e.g. Ama Mensah" {...control('name', { 'aria-required': true })} />,
                        { required: true })}
                      {field('phone', 'Phone',
                        <input type="tel" inputMode="tel" autoComplete="tel" placeholder="+233 20 123 4567" {...control('phone', { 'aria-required': true })} />,
                        { required: true })}
                      {field('email', 'Email',
                        <input type="email" autoComplete="email" placeholder="you@example.com" {...control('email')} />)}
                      {field('shootType', 'Shoot type',
                        <span className="ct-select">
                          <select {...control('shootType')}>
                            <option value="">Choose one</option>
                            {SHOOT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="m6 9 6 6 6-6" />
                          </svg>
                        </span>)}
                      {field('preferredDate', 'Preferred date',
                        <input type="date" min={todayIso()} {...control('preferredDate')} />)}
                      {field('location', 'Location',
                        <input type="text" autoComplete="address-level2" placeholder="e.g. East Legon, Accra" {...control('location')} />)}
                      {field('message', 'Message',
                        <textarea rows="4" placeholder="The occasion, timings, anything I should know." {...control('message', { 'aria-required': true })} />,
                        { required: true, wide: true })}

                      <div className="ct-form-foot">
                        <button type="submit" className="ct-btn ct-send" disabled={status === 'submitting'}>
                          {status === 'submitting' ? C.form.sending : C.form.send}
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>

              {/* Floating card over the form card's bottom edge */}
              <address className="ct-float ct-rv" style={{ '--ct-i': 4 }}>
                <p className="ct-float-title">{C.info.direct}</p>
                <ul className="ct-pills ct-pills--stack">
                  {direct.map(pill)}
                </ul>
              </address>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

// Outlined line icons for the contact pills (stroke = currentColor).
function Svg({ children }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}
function PhoneIcon() {
  return (
    <Svg>
      <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />
    </Svg>
  )
}
function MailIcon() {
  return (
    <Svg>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </Svg>
  )
}
function PinIcon() {
  return (
    <Svg>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </Svg>
  )
}
