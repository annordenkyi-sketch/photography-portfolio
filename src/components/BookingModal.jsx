import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import MonthCalendar from './admin/MonthCalendar.jsx'
import * as slotsService from '../services/slotsService.js'
import * as bookingsService from '../services/bookingsService.js'
import * as notificationsService from '../services/notificationsService.js'
import { submitNetlifyForm, readableDate } from '../services/netlifyForms.js'
import { useStudioProfile } from '../hooks/useStudioProfile.js'
import { useDemoVersion } from '../services/demoStorage.js'
import { formatCedis, depositFor, DEPOSIT_PERCENT } from '../data/packages.js'
import DepositReview from './booking/DepositReview.jsx'
import MockCheckout from './booking/MockCheckout.jsx'
import BookingSuccess from './booking/BookingSuccess.jsx'
import Button from './ui/Button.jsx'
import { ButtonArea } from './ui/buttonArea.js'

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
// Steps (indicator under the title): Details → Deposit → Payment → Done.
// - "Continue" saves the booking as Pending / Unpaid (bookingsService),
//   adds a "New booking" notification and emails the studio (Netlify Forms,
//   once). From then on the slot is held. Back from the deposit step edits
//   the same booking.
// - Deposit: total, 30% deposit (DEPOSIT_PERCENT), balance; "Pay deposit" or
//   "Pay later" (booking stays Pending / Unpaid).
// - Payment: a mock checkout (MoMo or card) — nothing is charged; it goes
//   through paymentsService.initiateDeposit(). While it processes the dialog
//   can't be closed.
// - Done: reference, amounts, receipt; or the "pay later" summary.
// Closing after Continue keeps the booking (Pending / Unpaid).
// - Closing plays the opening in reverse: ×, Cancel/Close, Escape
//   (dialog `cancel` event) or a click on the backdrop. The dialog is then
//   closed with close(), which returns focus to the element that opened it.

const CLOSE_MS = 260 // keep in sync with .bk-dialog.is-closing in CSS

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

const TITLES = {
  details: () => 'Book your session',
  review: () => 'Review and deposit',
  checkout: () => 'Pay your deposit',
  success: (paid) => (paid ? 'Deposit paid' : 'Booking received'),
}
const SUBTITLES = {
  details: () => 'Pick a date and I’ll confirm within 48 hours.',
  review: () => 'Check your booking, then pay the deposit or pay later.',
  checkout: () => 'Mobile Money or card — demo checkout, nothing is charged.',
  success: (paid) => (paid ? 'Thank you — here’s your receipt.' : 'Your slot is held while I review your request.'),
}

// What a visitor sees on a time they can't pick.
const SLOT_NOTE = { pending: 'Pending', booked: 'Booked', blocked: 'Unavailable', passed: 'Passed', soon: 'Too soon' }

// Times grouped by when they start.
const TIME_GROUPS = [
  { id: 'morning', label: 'Morning', test: (h) => h < 12 },
  { id: 'afternoon', label: 'Afternoon', test: (h) => h >= 12 && h < 17 },
  { id: 'evening', label: 'Evening', test: (h) => h >= 17 },
]
const startHour = (run) => Number(String(run.startSlot.start).split(':')[0])

function shortDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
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
  const studio = useStudioProfile()
  // details → review → checkout → success
  const [step, setStep] = useState('details')
  const [bookingId, setBookingId] = useState(null) // saved on Continue
  const [summary, setSummary] = useState(null) // { slotLabel, location }
  const [payment, setPayment] = useState(null) // the paid deposit, if any
  const [processing, setProcessing] = useState(false)
  const processingRef = useRef(false)
  const [closeBlocked, setCloseBlocked] = useState(false)
  const [closing, setClosing] = useState(false)
  const [date, setDate] = useState('')
  const [slotRun, setSlotRun] = useState(null)

  const today = new Date()
  const [monthView, setMonthView] = useState({ month: today.getMonth(), year: today.getFullYear() })

  const slotsNeeded = slotsService.getPackageSlotCount(pkg.name)
  const deposit = depositFor(pkg.amount)
  // Once saved, the visitor's own booking mustn't block their own slot.
  // Public bookings follow the studio's notice rule (e.g. 24 hours ahead) and
  // booking window (e.g. 12 months); the admin's own pickers don't.
  const rules = slotsService.getBookingRules()
  const own = { ignoreBookingId: bookingId || null, minNoticeHours: rules.minNoticeHours }
  const lastIso = slotsService.getLastBookableDate()
  const lastDay = new Date(`${lastIso}T00:00:00`)
  const lastMonthIndex = lastDay.getFullYear() * 12 + lastDay.getMonth()
  // Re-read slots whenever demo data changes (this tab or another one, e.g.
  // the admin books or blocks a time while the pop-up is open).
  const dataVersion = useDemoVersion()

  // A package that needs every slot of the day is a full-day shoot: there is
  // only one possible time, so the time step is skipped.
  const dailySlots = slotsService.getSettings().slots?.length || 4
  const isFullDay = slotsNeeded >= dailySlots

  // Each day gets a dot — open (green), few left (amber, half or fewer of its
  // times free), full (grey) — plus a spoken label for screen readers.
  const dateMeta = useMemo(() => {
    const todayIso = slotsService.localIso() // local date, not UTC
    const spoken = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    return (iso) => {
      if (iso < todayIso) return { status: 'default', disabled: true, ariaLabel: `${spoken(iso)}, past date` }
      if (iso > lastIso) return { status: 'default', disabled: true, ariaLabel: `${spoken(iso)}, not open for booking yet` }
      const avail = slotsService.getDayAvailability(iso, own)
      if (avail.kind === 'offday' || avail.kind === 'blocked') {
        return { status: avail.kind, disabled: true, ariaLabel: `${spoken(iso)}, not available` }
      }
      const all = slotsService.getDaySlots(iso, slotsNeeded, own)
      const free = all.filter((r) => r.status === 'available').length
      // Full days stay selectable so the visitor can see why (every time is shown, greyed).
      if (!free) return { status: 'full', dot: 'full', ariaLabel: `${spoken(iso)}, fully booked` }
      if (isFullDay) return { status: avail.kind, dot: 'open', ariaLabel: `${spoken(iso)}, available` }
      return {
        status: avail.kind,
        dot: free <= all.length / 2 ? 'few' : 'open',
        ariaLabel: `${spoken(iso)}, ${free} time${free === 1 ? '' : 's'} free`,
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotsNeeded, isFullDay, bookingId, dataVersion, lastIso])

  // Don't page back into past months, or beyond the booking window.
  function changeMonth(next) {
    const floor = today.getFullYear() * 12 + today.getMonth()
    const idx = next.year * 12 + next.month
    if (idx >= floor && idx <= lastMonthIndex) setMonthView(next)
  }

  // Every time on the chosen date with its state (the same list the admin
  // Calendar is built from); only "available" ones can be picked.
  const daySlots = useMemo(() => {
    if (!date) return []
    return slotsService.getDaySlots(date, slotsNeeded, own)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, slotsNeeded, bookingId, dataVersion])
  const runs = useMemo(() => daySlots.filter((r) => r.status === 'available'), [daySlots])
  const nextFree = useMemo(() => (date && runs.length === 0 ? slotsService.getNextAvailableDate(date, slotsNeeded, own) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date, runs.length, slotsNeeded, bookingId, dataVersion])

  // A picked time that just became unavailable (booked in another tab) is dropped.
  useEffect(() => {
    if (slotRun && !runs.some((r) => r.slotIds.join() === slotRun.slotIds.join())) setSlotRun(null)
  }, [runs, slotRun])

  // After a date is picked, bring its times into view (they sit below the
  // calendar and were easy to miss, especially on phones).
  const slotsRef = useRef(null)
  const revealSlots = useRef(false)
  useEffect(() => {
    if (!revealSlots.current || !date) return
    revealSlots.current = false
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    slotsRef.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [date])

  // Keep onClose stable for the native dialog listeners
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  // Animated close: play the exit, then close() the dialog (which fires
  // `close` → onClose and returns focus to the opener).
  const closingRef = useRef(false)
  const closeTimer = useRef(null)
  function requestClose() {
    // A payment in progress can't be abandoned half-way.
    if (processingRef.current) { setCloseBlocked(true); return }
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
    revealSlots.current = true
    setDate(iso)
    const d = new Date(`${iso}T00:00:00`)
    setMonthView((m) => (m.month === d.getMonth() && m.year === d.getFullYear() ? m : { month: d.getMonth(), year: d.getFullYear() }))
    // Full-day shoots have one possible time: choose it automatically.
    setSlotRun(isFullDay ? slotsService.getAvailableRuns(iso, slotsNeeded, own)[0] || null : null)
    setFieldError('date', '')
    setFieldError('slot', '')
  }

  function pickSlot(run) {
    setSlotRun(run)
    setFieldError('slot', '')
  }

  function goTo(next) {
    setStep(next)
    scrollRef.current?.scrollTo({ top: 0 })
  }

  function setPaymentProcessing(on) {
    processingRef.current = on
    setProcessing(on)
    if (!on) setCloseBlocked(false)
  }

  // "Continue": validate, then save (or update) the booking and go on to
  // the deposit step.
  function handleSubmit(e) {
    e.preventDefault()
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

    // The slot may have gone since the calendar was drawn (another tab).
    const run = slotRun
    const stillFree = slotsService.getAvailableRuns(date, slotsNeeded, own)
      .some((r) => r.slotIds.join() === run.slotIds.join())
    if (!stillFree) {
      setSlotRun(null)
      setFieldError('slot', 'That time was just taken — please pick another.')
      document.getElementById('bk2-date-group')?.focus()
      return
    }

    const values = form
    const town = values.town.trim()
    const location = `${town}, ${values.region}`
    const slotLabel = isFullDay ? 'Full day (timings to agree)' : run.label
    const record = {
      clientName: values.name.trim(),
      phone: values.phone.trim(),
      email: values.email.trim(),
      package: pkg.name,
      totalAmount: pkg.amount,
      date,
      time: run.startSlot.start,
      slotIds: run.slotIds,
      location,
      notes: values.notes.trim(),
      status: 'pending',
      source: 'online',
    }

    if (bookingId) {
      // Back → edited → Continue: same booking, slot moves; no new email.
      bookingsService.update(bookingId, record)
    } else {
      const created = bookingsService.add(record)
      setBookingId(created.id)
      notificationsService.add({
        type: 'new_booking',
        message: `New booking from ${record.clientName}`,
        targetType: 'booking',
        targetId: created.id,
      })
      // Email the studio too (Netlify Forms). The booking is already saved,
      // so a failed email doesn't stop the visitor.
      submitNetlifyForm('booking', {
        package: pkg.name,
        price: formatCedis(pkg.amount),
        deposit: deposit > 0 ? `${formatCedis(deposit)} (${DEPOSIT_PERCENT}%)` : '',
        date: readableDate(date),
        time: slotLabel,
        region: values.region,
        town,
        name: values.name,
        phone: values.phone,
        email: values.email,
        notes: values.notes,
      })
    }
    setSummary({ slotLabel, location })
    goTo('review')
  }

  const booking = bookingId ? bookingsService.getById(bookingId) : null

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
      <ButtonArea.Provider value="booking">
      <div className="bk2-shell" ref={scrollRef}>
        <header className="bk2-head bk-in" style={{ '--i': 0 }}>
          <div>
            <h2 id="bk2-title" className="bk2-title">{TITLES[step](payment)}</h2>
            <p className="bk2-sub">{SUBTITLES[step](payment)}</p>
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

        {closeBlocked && processing && (
          <p className="bkx-busy-note" role="status">Payment in progress — please wait a moment.</p>
        )}

        <Fragment key={step}>
        {step === 'review' && booking && (
          <DepositReview
            booking={booking}
            pkg={pkg}
            slotLabel={summary.slotLabel}
            location={summary.location}
            onBack={() => goTo('details')}
            onPay={() => goTo('checkout')}
            onPayLater={() => { setPayment(null); goTo('success') }}
          />
        )}
        {step === 'checkout' && booking && (
          <MockCheckout
            booking={booking}
            amount={Math.min(deposit, booking.totalAmount)}
            onProcessingChange={setPaymentProcessing}
            onPaid={(p) => { setPayment(p); goTo('success') }}
            onPayLater={() => { setPayment(null); goTo('success') }}
            onBack={() => goTo('review')}
          />
        )}
        {step === 'success' && booking && (
          <BookingSuccess
            booking={booking}
            payment={payment}
            pkg={pkg}
            slotLabel={summary.slotLabel}
            studio={studio}
            onClose={requestClose}
          />
        )}
        {step === 'details' && (
          <>
            <form id="bk2-form" className="bk2-body" onSubmit={handleSubmit} noValidate>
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
                    Greyed-out dates are closed; full dates show their booked times. Need an evening or a Sunday? Choose the
                    nearest date and say so in your notes, and I&rsquo;ll tell you what&rsquo;s possible.
                  </p>
                  <MonthCalendar
                    month={monthView.month}
                    year={monthView.year}
                    onMonthChange={changeMonth}
                    datePicker
                    prevDisabled={monthView.year * 12 + monthView.month <= today.getFullYear() * 12 + today.getMonth()}
                    nextDisabled={monthView.year * 12 + monthView.month >= lastMonthIndex}
                    selectedDate={date}
                    onSelectDate={pickDate}
                    dateMeta={dateMeta}
                    compact
                  />
                  <p className="bk2-legend">
                    <span><i className="month-calendar-dot month-calendar-dot--open" aria-hidden="true" />Open</span>
                    <span><i className="month-calendar-dot month-calendar-dot--few" aria-hidden="true" />Few left</span>
                    <span><i className="month-calendar-dot month-calendar-dot--full" aria-hidden="true" />Full</span>
                  </p>
                  {errors.date && <p id="bk2-date-err" className="bk2-error" role="alert">{errors.date}</p>}
                </div>

                {date && isFullDay && runs.length > 0 && (
                  <div className="bk2-slots" ref={slotsRef}>
                    <p className="bk2-slots-label">Full day · {longDate(date)}</p>
                    <p className="bk2-help bk-slot" style={{ '--i': 0 }}>
                      We&rsquo;ll agree the exact timings together, from preparations to the end of the day.
                    </p>
                  </div>
                )}

                {date && !(isFullDay && runs.length > 0) && (
                  <div className="bk2-slots" ref={slotsRef}>
                    <p className="bk2-slots-label" id="bk2-slots-label">Times · {longDate(date)}</p>
                    {runs.length === 0 && (
                      <div className="bk2-full bk-slot" style={{ '--i': 0 }} role="status">
                        <p><strong>Fully booked</strong> — no free times on this date.</p>
                        {nextFree ? (
                          <Button skin="bk2-next bk-press" onClick={() => pickDate(nextFree)}>
                            Next available: {shortDate(nextFree)}
                          </Button>
                        ) : (
                          <p className="bk2-help">No free dates in the next few months — send a request with your notes.</p>
                        )}
                      </div>
                    )}
                    {!isFullDay && daySlots.length > 0 && (
                      // Every time is shown, grouped Morning / Afternoon / Evening; ones that
                      // can't be picked are greyed with a label, so nothing looks missing.
                      // Re-keyed per date so the chips stagger in each time.
                      <div className="bk2-times" key={date}>
                        {TIME_GROUPS.map((g) => ({ ...g, runs: daySlots.filter((r) => g.test(startHour(r))) }))
                          .filter((g) => g.runs.length > 0)
                          .map((g, gi, groups) => {
                            const offset = groups.slice(0, gi).reduce((n, x) => n + x.runs.length, 0)
                            return (
                              <div className="bk2-time-group" key={g.id} role="group" aria-labelledby={`bk2-grp-${g.id}`}>
                                <p className="bk2-group-label" id={`bk2-grp-${g.id}`}>{g.label}</p>
                                <div className="bk2-chips">
                                  {g.runs.map((run, i) => {
                                    const picked = slotRun?.startSlot.id === run.startSlot.id
                                    const open = run.status === 'available'
                                    return (
                                      <button
                                        key={run.startSlot.id}
                                        type="button"
                                        className={`bk2-chip bk-slot${picked ? ' is-picked' : ''}${open ? '' : ' is-off'}`}
                                        style={{ '--i': offset + i }}
                                        data-status={run.status}
                                        disabled={!open}
                                        aria-pressed={open ? picked : undefined}
                                        aria-label={open ? run.label : `${run.label}, ${SLOT_NOTE[run.status].toLowerCase()}`}
                                        onClick={() => pickSlot(run)}
                                      >
                                        <span className="bk2-chip-time">{run.label}</span>
                                        {!open && <span className="bk2-chip-note" aria-hidden="true">{SLOT_NOTE[run.status]}</span>}
                                      </button>
                                    )
                                  })}
                                </div>
                              </div>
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
              <p className="bk2-reassure bk2-reassure--inline">
                Next you&rsquo;ll see the {DEPOSIT_PERCENT}% deposit — pay it online now or later. I confirm within 48 hours.
              </p>
            </form>

            <footer className="bk2-foot bk-in" style={{ '--i': 4 }}>
              {/* Reassurance at the moment of commitment. */}
              <p className="bk2-reassure">
                Next you&rsquo;ll see the {DEPOSIT_PERCENT}% deposit — pay it online now or later. I confirm within 48 hours.
              </p>
              <dl className="bk2-totals">
                <div><dt>Price from</dt><dd>{formatCedis(pkg.amount)}</dd></div>
                {deposit > 0 && (
                  <div><dt>Deposit ({DEPOSIT_PERCENT}%)</dt><dd>{formatCedis(deposit)}</dd></div>
                )}
              </dl>
              <Button type="submit" form="bk2-form" className="bk-submit">
                <span>Continue</span>
                <span className="bk-submit-bar" aria-hidden="true" />
              </Button>
            </footer>
          </>
        )}
        </Fragment>
      </div>
      </ButtonArea.Provider>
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
