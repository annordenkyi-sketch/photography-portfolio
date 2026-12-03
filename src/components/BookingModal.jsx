import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import MonthCalendar from './admin/MonthCalendar.jsx'
import * as slotsService from '../services/slotsService.js'
import { submitNetlifyForm, readableDate } from '../services/netlifyForms.js'
import { realContact } from '../services/studioProfileService.js'
import { useStudioProfile } from '../hooks/useStudioProfile.js'
import { formatCedis } from '../data/packages.js'

// Booking dialog opened from the Packages page (native <dialog>).
//
// Layout: desktop = two columns (package summary with photo | form);
// phones = full-screen sheet with a compact summary on top. The form has
// three sections (Your details · Date and time · Location and notes) with
// floating labels and inline validation, and a sticky footer with the
// price, the deposit (due after confirmation), a "Nothing to pay now" line
// and "Send booking request". Full-day packages skip the time step.
//
// Motion (CSS: rule 10 "/packages + booking pop-up motion" and the
// BOOKING DIALOG block in index.css; reduced motion keeps fades only):
// - Opens with a scale + fade from the clicked card (`origin` = card
//   centre in viewport px); the blurred backdrop fades in. On phones the
//   sheet rises instead.
// - Summary, header, each section and the footer appear one after another.
// - Picking a date staggers the time-slot chips in.
// - Sending shows a "Sending request…" state while the request goes to the
//   studio (Netlify Forms → email; nothing is saved in the visitor's
//   browser), then a success screen with a drawn checkmark and the booking
//   summary sliding in. If it can't be sent, an error under the form says
//   so and the visitor can try again.
// - Closing plays the opening in reverse: ×, Cancel/Close, Escape
//   (dialog `cancel` event) or a click on the backdrop. The dialog is then
//   closed with close(), which returns focus to the element that opened it.

const CLOSE_MS = 260 // keep in sync with .bk-dialog.is-closing in CSS
const SEND_MS = 650 // short "Sending request…" state before the success screen

// Ghana's 16 regions.
const REGIONS = [
  'Ahafo', 'Ashanti', 'Bono', 'Bono East', 'Central', 'Eastern',
  'Greater Accra', 'North East', 'Northern', 'Oti', 'Savannah',
  'Upper East', 'Upper West', 'Volta', 'Western', 'Western North',
]

const emptyForm = { name: '', phone: '', email: '', region: '', town: '', notes: '' }

// Order used to move focus to the first problem on submit.
const FIELD_ORDER = ['name', 'phone', 'email', 'date', 'slot', 'region', 'town']
const FOCUS_ID = {
  name: 'bk2-name', phone: 'bk2-phone', email: 'bk2-email',
  date: 'bk2-date-group', slot: 'bk2-date-group',
  region: 'bk2-region', town: 'bk2-town',
}

function validateField(field, values, extra = {}) {
  const v = (values[field] ?? '').trim?.() ?? ''
  switch (field) {
    case 'name':
      return v ? '' : 'Please enter your full name.'
    case 'phone':
      if (!v) return 'Please enter a phone number.'
      return /^\+?[\d\s()-]{9,}$/.test(v) ? '' : 'Please enter a valid phone number, e.g. +233 24 123 4567.'
    case 'email':
      return !v || /^\S+@\S+\.\S+$/.test(v) ? '' : 'Please enter a valid email address, or leave it blank.'
    case 'region':
      return v ? '' : 'Please choose a region.'
    case 'town':
      return v ? '' : 'Please enter your town or area.'
    case 'date':
      return extra.date ? '' : 'Please pick a date.'
    case 'slot':
      return !extra.date || extra.slotRun ? '' : 'Please pick an available time.'
    default:
      return ''
  }
}

function longDate(iso) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

export default function BookingModal({ pkg, onClose, origin = null, photo = null }) {
  const dialogRef = useRef(null)
  const scrollRef = useRef(null)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const { phone: realPhone } = realContact(useStudioProfile())
  const [closing, setClosing] = useState(false)
  const [date, setDate] = useState('')
  const [slotRun, setSlotRun] = useState(null)

  const today = new Date()
  const [monthView, setMonthView] = useState({ month: today.getMonth(), year: today.getFullYear() })

  const slotsNeeded = slotsService.getPackageSlotCount(pkg.name)
  const deposit = Math.round(((pkg.amount || 0) * (pkg.depositPercent || 0)) / 100)

  // A package that needs every slot of the day is a full-day shoot: there is
  // only one possible time, so the time step is skipped.
  const dailySlots = slotsService.getSettings().slots?.length || 4
  const isFullDay = slotsNeeded >= dailySlots

  // Day labels in client language ("2 free", "Free", "Full", "Off") — not
  // the admin's slot counts — plus a spoken label for screen readers.
  const dateMeta = useMemo(() => {
    const todayIso = today.toISOString().split('T')[0]
    const spoken = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    return (iso) => {
      if (iso < todayIso) return { status: 'default', disabled: true, ariaLabel: `${spoken(iso)}, past date` }
      const avail = slotsService.getDayAvailability(iso)
      if (avail.kind === 'offday' || avail.kind === 'blocked') {
        return { status: avail.kind, label: 'Off', disabled: true, ariaLabel: `${spoken(iso)}, not available` }
      }
      const free = slotsService.getAvailableRuns(iso, slotsNeeded).length
      if (!free) return { status: 'full', label: 'Full', disabled: true, ariaLabel: `${spoken(iso)}, fully booked` }
      if (isFullDay) return { status: avail.kind, label: 'Free', ariaLabel: `${spoken(iso)}, available` }
      return {
        status: avail.kind,
        label: `${free} free`,
        ariaLabel: `${spoken(iso)}, ${free} time${free === 1 ? '' : 's'} free`,
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotsNeeded, isFullDay])

  // Don't page back into months that are entirely in the past.
  function changeMonth(next) {
    const floor = today.getFullYear() * 12 + today.getMonth()
    if (next.year * 12 + next.month >= floor) setMonthView(next)
  }

  const runs = useMemo(() => {
    if (!date) return []
    return slotsService.getAvailableRuns(date, slotsNeeded)
  }, [date, slotsNeeded])

  // Keep onClose stable for the native dialog listeners
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  // Animated close: play the exit, then close() the dialog (which fires
  // `close` → onClose and returns focus to the opener).
  const closingRef = useRef(false)
  const closeTimer = useRef(null)
  function requestClose() {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    closeTimer.current = window.setTimeout(() => { dialogRef.current?.close() }, reduced ? 120 : CLOSE_MS)
  }
  const requestCloseRef = useRef(requestClose)
  requestCloseRef.current = requestClose

  // Open as a modal, growing from the clicked card (origin set before
  // first paint so the animation starts there).
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    if (!dialog.open) dialog.showModal()
    if (origin) {
      const r = dialog.getBoundingClientRect()
      dialog.style.setProperty('--bk-origin', `${Math.round(origin.x - r.left)}px ${Math.round(origin.y - r.top)}px`)
    }
    const onNativeClose = () => onCloseRef.current()
    const onCancel = (e) => {
      if (e.cancelable) { e.preventDefault(); requestCloseRef.current() }
    }
    dialog.addEventListener('close', onNativeClose)
    dialog.addEventListener('cancel', onCancel)
    return () => {
      dialog.removeEventListener('close', onNativeClose)
      dialog.removeEventListener('cancel', onCancel)
      window.clearTimeout(closeTimer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleBackdropClick(e) {
    if (e.target === dialogRef.current) requestClose()
  }

  function setFieldError(field, message) {
    setErrors((prev) => {
      if ((prev[field] || '') === message) return prev
      const next = { ...prev }
      if (message) next[field] = message
      else delete next[field]
      return next
    })
  }

  function handleChange(e) {
    const { name, value } = e.target
    const next = { ...form, [name]: value }
    setForm(next)
    // Once a field has been left once, re-check it as the user types.
    if (touched[name] || errors[name]) setFieldError(name, validateField(name, next))
  }

  function handleBlur(e) {
    const { name } = e.target
    setTouched((t) => ({ ...t, [name]: true }))
    setFieldError(name, validateField(name, form))
  }

  function pickDate(iso) {
    setDate(iso)
    // Full-day shoots have one possible time: choose it automatically.
    setSlotRun(isFullDay ? slotsService.getAvailableRuns(iso, slotsNeeded)[0] || null : null)
    setFieldError('date', '')
    setFieldError('slot', '')
  }

  function pickSlot(run) {
    setSlotRun(run)
    setFieldError('slot', '')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (sending) return
    const extra = { date, slotRun }
    const all = {}
    for (const f of FIELD_ORDER) {
      const msg = validateField(f, form, extra)
      if (msg) all[f] = msg
    }
    setErrors(all)
    setTouched({ name: true, phone: true, email: true, region: true, town: true })
    const first = FIELD_ORDER.find((f) => all[f])
    if (first) {
      document.getElementById(FOCUS_ID[first])?.focus()
      return
    }

    setSending(true)
    setSendError('')
    const values = form
    const run = slotRun
    const day = date
    const town = values.town.trim()
    const location = `${town}, ${values.region}`
    const slotLabel = isFullDay ? 'Full day (timings to agree)' : run.label
    const startedAt = performance.now()

    // Send the request to the studio (Netlify Forms → email). Nothing is
    // saved in the visitor's browser.
    const result = await submitNetlifyForm('booking', {
      package: pkg.name,
      price: formatCedis(pkg.amount),
      deposit: deposit > 0 ? `${formatCedis(deposit)} (${pkg.depositPercent}%), after confirmation` : '',
      date: readableDate(day),
      time: slotLabel,
      region: values.region,
      town,
      name: values.name,
      phone: values.phone,
      email: values.email,
      notes: values.notes,
    })
    // Keep the "Sending request…" state up briefly so it doesn't flash.
    const wait = SEND_MS - (performance.now() - startedAt)
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))

    if (!result.ok) {
      setSending(false)
      setSendError(
        `Your request couldn’t be sent just now. Please try again in a moment${realPhone ? `, or call ${realPhone}` : ''}.`,
      )
      return
    }

    setSubmitted({ date: day, slotLabel, location })
    setSending(false)
    setForm(emptyForm)
    setErrors({})
    setTouched({})
    setDate('')
    setSlotRun(null)
    scrollRef.current?.scrollTo({ top: 0 })
  }

  const fieldProps = (name) => ({
    name,
    value: form[name],
    onChange: handleChange,
    onBlur: handleBlur,
    error: errors[name],
  })

  return (
    <dialog
      ref={dialogRef}
      className={`bk2 bk-dialog${closing ? ' is-closing' : ''}`}
      onClick={handleBackdropClick}
      aria-labelledby="bk2-title"
    >
      <div className="bk2-shell" ref={scrollRef}>
        <header className="bk2-head bk-in" style={{ '--i': 0 }}>
          <div>
            <h2 id="bk2-title" className="bk2-title">{submitted ? 'Request sent' : 'Book your session'}</h2>
            <p className="bk2-sub">
              {submitted ? 'Thank you — here’s what you requested.' : 'Pick a date and I’ll confirm within 48 hours.'}
            </p>
          </div>
          <button type="button" className="bk2-close" onClick={requestClose} aria-label="Close booking dialog">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>

        <aside className="bk2-summary bk-in" style={{ '--i': 0 }} aria-label="Package summary">
          <div className="bk2-photo">
            {photo && <img src={photo.src} alt={photo.alt} width="800" height="600" loading="lazy" decoding="async" />}
          </div>
          <div className="bk2-summary-body">
            <p className="bk2-eyebrow">Your package</p>
            <p className="bk2-pkg-name">{pkg.name}</p>
            <p className="bk2-pkg-price">From {pkg.price}</p>
            <p className="bk2-pkg-meta">
              <span>{pkg.duration}</span>
              {pkg.editedPhotos != null && <span>{pkg.editedPhotos} edited photos</span>}
            </p>
            {pkg.features?.length > 0 && (
              <ul className="bk2-includes" aria-label="What’s included">
                {pkg.features.map((f) => (
                  <li key={f}>
                    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5l3 3 7-7" /></svg>
                    {f}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {submitted ? (
          <Confirmation booking={submitted} pkg={pkg} deposit={deposit} onClose={requestClose} />
        ) : (
          <>
            <form id="bk2-form" className="bk2-body" onSubmit={handleSubmit} noValidate aria-busy={sending || undefined}>
              <fieldset className="bk2-section bk-in" style={{ '--i': 1 }}>
                <legend><span className="bk2-step" aria-hidden="true">1</span>Your details</legend>
                <TextField id="bk2-name" label="Full name" required autoComplete="name" {...fieldProps('name')} />
                <div className="bk2-row">
                  <TextField id="bk2-phone" label="Phone number" type="tel" required autoComplete="tel" inputMode="tel" {...fieldProps('phone')} />
                  <TextField id="bk2-email" label="Email (optional)" type="email" autoComplete="email" {...fieldProps('email')} />
                </div>
              </fieldset>

              <fieldset className="bk2-section bk-in" style={{ '--i': 2 }}>
                <legend><span className="bk2-step" aria-hidden="true">2</span>Date and time</legend>
                <div
                  id="bk2-date-group"
                  tabIndex={-1}
                  className={`bk2-date${errors.date ? ' has-error' : ''}`}
                  aria-describedby={errors.date ? 'bk2-date-err' : 'bk2-date-help'}
                >
                  <p id="bk2-date-help" className="bk2-help">
                    {isFullDay ? 'Full-day shoot: pick a free date.' : 'Pick a free date, then a time.'}{' '}
                    Greyed-out dates are taken or closed. Need an evening or a Sunday? Choose the
                    nearest date and say so in your notes, and I&rsquo;ll tell you what&rsquo;s possible.
                  </p>
                  <MonthCalendar
                    month={monthView.month}
                    year={monthView.year}
                    onMonthChange={changeMonth}
                    datePicker
                    prevDisabled={monthView.year * 12 + monthView.month <= today.getFullYear() * 12 + today.getMonth()}
                    selectedDate={date}
                    onSelectDate={pickDate}
                    dateMeta={dateMeta}
                    compact
                  />
                  {errors.date && <p id="bk2-date-err" className="bk2-error" role="alert">{errors.date}</p>}
                </div>

                {date && isFullDay && runs.length > 0 && (
                  <div className="bk2-slots">
                    <p className="bk2-slots-label">Full day · {longDate(date)}</p>
                    <p className="bk2-help bk-slot" style={{ '--i': 0 }}>
                      We&rsquo;ll agree the exact timings together, from preparations to the end of the day.
                    </p>
                  </div>
                )}

                {date && !(isFullDay && runs.length > 0) && (
                  <div className="bk2-slots">
                    <p className="bk2-slots-label" id="bk2-slots-label">Available times · {longDate(date)}</p>
                    {runs.length === 0 ? (
                      <p className="bk2-help bk-slot" style={{ '--i': 0 }}>No times left on this date — try another.</p>
                    ) : (
                      // Re-keyed per date so the chips stagger in each time.
                      <div className="bk2-chips" role="group" aria-labelledby="bk2-slots-label" key={date}>
                        {runs.map((run, i) => {
                          const picked = slotRun?.startSlot.id === run.startSlot.id
                          return (
                            <button
                              key={run.startSlot.id}
                              type="button"
                              className={`bk2-chip bk-slot${picked ? ' is-picked' : ''}`}
                              style={{ '--i': i }}
                              aria-pressed={picked}
                              onClick={() => pickSlot(run)}
                            >
                              {run.label}
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {errors.slot && <p className="bk2-error" role="alert">{errors.slot}</p>}
                  </div>
                )}
              </fieldset>

              <fieldset className="bk2-section bk-in" style={{ '--i': 3 }}>
                <legend><span className="bk2-step" aria-hidden="true">3</span>Location and notes</legend>
                <div className="bk2-row">
                  <SelectField id="bk2-region" label="Region" required options={REGIONS} {...fieldProps('region')} />
                  <TextField id="bk2-town" label="Town or area" required autoComplete="address-level2" {...fieldProps('town')} />
                </div>
                <TextField id="bk2-notes" label="Notes (optional)" as="textarea" {...fieldProps('notes')} hint="Who’s involved, the occasion, any style references." />
              </fieldset>
            </form>

            <footer className="bk2-foot bk-in" style={{ '--i': 4 }}>
              {/* Reassurance at the moment of commitment: this is a request. */}
              <p className="bk2-reassure">
                Nothing to pay now. I&rsquo;ll confirm within 48 hours, then we arrange the deposit.
              </p>
              <dl className="bk2-totals">
                <div><dt>Price from</dt><dd>{formatCedis(pkg.amount)}</dd></div>
                {deposit > 0 && (
                  <div><dt>Deposit after I confirm ({pkg.depositPercent}%)</dt><dd>{formatCedis(deposit)}</dd></div>
                )}
              </dl>
              {sendError && <p className="bk2-error bk2-send-error" role="alert">{sendError}</p>}
              <button
                type="submit"
                form="bk2-form"
                className={`bk2-confirm bk-press bk-submit${sending ? ' is-sending' : ''}`}
                disabled={sending}
              >
                <span>{sending ? 'Sending request…' : 'Send booking request'}</span>
                <span className="bk-submit-bar" aria-hidden="true" />
              </button>
              <p className="pk-sr-only" role="status">{sending ? 'Sending your booking request…' : ''}</p>
            </footer>
          </>
        )}
      </div>
    </dialog>
  )
}

// Floating-label text input / textarea with an inline error.
function TextField({ id, name, label, value, onChange, onBlur, error, required, type = 'text', as, autoComplete, inputMode, hint }) {
  const Tag = as === 'textarea' ? 'textarea' : 'input'
  const describedBy = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
  return (
    <div className={`bk2-field${error ? ' has-error' : ''}${as === 'textarea' ? ' bk2-field--area' : ''}`}>
      <Tag
        id={id}
        name={name}
        type={Tag === 'input' ? type : undefined}
        rows={Tag === 'textarea' ? 3 : undefined}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        placeholder=" "
        autoComplete={autoComplete}
        inputMode={inputMode}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      <label htmlFor={id}>{label}{required && <span className="bk2-req" aria-hidden="true"> *</span>}</label>
      {hint && !error && <p id={`${id}-hint`} className="bk2-hint">{hint}</p>}
      {error && <p id={`${id}-err`} className="bk2-error" role="alert">{error}</p>}
    </div>
  )
}

// Floating-label select (label floats once a value is chosen).
function SelectField({ id, name, label, value, onChange, onBlur, error, required, options }) {
  return (
    <div className={`bk2-field bk2-field--select${error ? ' has-error' : ''}${value ? ' has-value' : ''}`}>
      <select
        id={id}
        name={name}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
      >
        <option value="" disabled hidden />
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <label htmlFor={id}>{label}{required && <span className="bk2-req" aria-hidden="true"> *</span>}</label>
      {error && <p id={`${id}-err`} className="bk2-error" role="alert">{error}</p>}
    </div>
  )
}

function Confirmation({ booking, pkg, deposit, onClose }) {
  const headingRef = useRef(null)
  // Move focus to the result so keyboard and screen-reader users land on it.
  useEffect(() => { headingRef.current?.focus() }, [])

  return (
    <div className="bk2-body bk2-done bk-confirm">
      <svg className="bk-check" viewBox="0 0 52 52" width="56" height="56" aria-hidden="true">
        <circle className="bk-check-ring" cx="26" cy="26" r="24" fill="none" />
        <path className="bk-check-mark" fill="none" d="M15 27 l7 7 l15 -16" />
      </svg>
      <h3 ref={headingRef} tabIndex={-1}>Booking request received</h3>
      <div className="bk-confirm-body">
        <p className="bk2-done-text">
          Your slot is held while I review your request. I’ll be in touch within 48 hours to confirm
          and arrange the deposit.
        </p>
        <dl className="bk2-recap">
          <div><dt>Package</dt><dd>{pkg.name}</dd></div>
          <div><dt>Date</dt><dd>{longDate(booking.date)}</dd></div>
          <div><dt>Time</dt><dd>{booking.slotLabel}</dd></div>
          <div><dt>Location</dt><dd>{booking.location}</dd></div>
          <div><dt>Price from</dt><dd>{formatCedis(pkg.amount)}</dd></div>
          {deposit > 0 && <div><dt>Deposit after I confirm</dt><dd>{formatCedis(deposit)}</dd></div>}
        </dl>
        <button type="button" className="bk2-confirm bk-press" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}
