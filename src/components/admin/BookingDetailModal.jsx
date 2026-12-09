import { useMemo, useRef, useState } from 'react'
import AdminModal from './AdminModal.jsx'
import MonthCalendar from './MonthCalendar.jsx'
import { BookingStatusBadge, PaymentStateBadge } from './StatusBadge.jsx'
import PaymentReceiptModal from './PaymentReceiptModal.jsx'
import * as bookingsService from '../../services/bookingsService.js'
import * as paymentsService from '../../services/paymentsService.js'
import * as slotsService from '../../services/slotsService.js'
import * as notificationsService from '../../services/notificationsService.js'
import * as demoTour from '../../services/demoTour.js'
import { useDemoData } from '../../services/demoStorage.js'
import { toIsoDate } from './MonthCalendar.jsx'
import { formatCedis, METHOD_LABEL, fromIsoDate } from '../../utils/adminFormat.js'

const METHOD_KEYS = Object.keys(METHOD_LABEL)

function shortDate(iso) {
  return fromIsoDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function formatDate(iso) {
  return fromIsoDate(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatPaymentDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function slotLabelFor(slotIds) {
  if (!Array.isArray(slotIds) || slotIds.length === 0) return null
  const all = slotsService.getSettings().slots
  const chunk = all.filter((s) => slotIds.includes(s.id))
  if (chunk.length === 0) return null
  if (chunk.length === 1) return chunk[0].label
  return `${chunk[0].start} – ${chunk[chunk.length - 1].end} (${chunk.length} slots)`
}

// wa.me wants the number with country code, digits only.
function whatsappHref(phone) {
  return `https://wa.me/${String(phone || '').replace(/\D/g, '')}`
}

// `initialAction: 'payment'` opens straight on the Record payment form (used
// by the "Still owed" list on the Payments page).
// What each payment was for, in plain words (no coloured badge per row).
function paymentType(p, all) {
  if (p.status === 'refunded') return 'Refunded'
  if (p.status === 'failed') return 'Failed'
  if (p.status === 'deposit_paid') return 'Deposit'
  const earlier = all.some((x) => x.id !== p.id && (x.status === 'paid' || x.status === 'deposit_paid') && x.date < p.date)
  return earlier ? 'Balance' : 'Payment'
}

// `initialTab`: 'details' (default) or 'payments' — e.g. when opened from the
// Payments page. Saving a payment always switches to Payments.
export default function BookingDetailModal({ id, onClose, onChanged, initialAction = null, initialTab = 'details' }) {
  // Re-read after every change (a payment recorded here, or anywhere else).
  const { booking, payments } = useDemoData(() => {
    const b = bookingsService.getById(id)
    return { booking: b, payments: b ? paymentsService.getByBookingId(id) : [] }
  })
  const [today] = useState(() => toIsoDate(new Date()))
  const [action, setAction] = useState(() => (initialAction === 'payment' ? 'payment' : null)) // null | 'reject' | 'reschedule' | 'cancel' | 'payment'
  const [payForm, setPayForm] = useState(() => {
    if (initialAction !== 'payment') return { amount: '', method: 'momo', day: '' }
    const s = paymentsService.suggestPayment(bookingsService.getById(id))
    return { amount: String(s.suggested), method: 'momo', day: toIsoDate(new Date()) }
  })
  const [payError, setPayError] = useState('')
  const [receipt, setReceipt] = useState(null) // { id, container } of the receipt on show
  const [savedNote, setSavedNote] = useState('') // shown in the window after a payment
  const [tab, setTab] = useState(initialTab === 'payments' ? 'payments' : 'details')
  const tabRefs = { details: useRef(null), payments: useRef(null) }
  // Reject / Cancel: refund what the client already paid (ticked by default).
  const [refundPaid, setRefundPaid] = useState(true)
  const [rejectReason, setRejectReason] = useState('')
  const [newDate, setNewDate] = useState(booking?.date || '')
  const [newSlotIds, setNewSlotIds] = useState([])
  const [clashMessage, setClashMessage] = useState('')
  const [monthView, setMonthView] = useState(() => {
    const base = booking?.date ? new Date(booking.date + 'T00:00:00') : new Date()
    return { month: base.getMonth(), year: base.getFullYear() }
  })

  const slotsNeeded = booking ? slotsService.getPackageSlotCount(booking.package) : 1
  // While rescheduling, this booking's own slots count as free (it can move
  // to another time on the same day, or keep its slot on a new date's run).
  const rescheduleRuns = useMemo(() => {
    if (!newDate || !booking) return []
    return slotsService.getAvailableRuns(newDate, slotsNeeded, { ignoreBookingId: id })
  }, [newDate, slotsNeeded, booking, id])

  const rescheduleDateMeta = useMemo(() => {
    return (iso) => {
      if (slotsService.isPastDate(iso)) return { status: 'past', label: '', disabled: true }
      const avail = slotsService.getDayAvailability(iso, { ignoreBookingId: id })
      if (avail.kind === 'offday') return { status: 'offday', label: 'Off', disabled: true }
      if (avail.kind === 'blocked') return { status: 'blocked', label: 'Blocked', disabled: true }
      const canFit = slotsService.getAvailableRuns(iso, slotsNeeded, { ignoreBookingId: id }).length > 0
      if (!canFit) return { status: 'full', label: 'Full', disabled: true }
      return { status: avail.kind, label: `${avail.available}/${avail.total}` }
    }
  }, [slotsNeeded, id])

  if (!booking) {
    return (
      <AdminModal onClose={onClose} labelledBy="booking-missing-title">
        <div className="admin-modal-panel">
          <h2 id="booking-missing-title">Booking not found</h2>
          <p>This booking no longer exists.</p>
          <div className="admin-modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          </div>
        </div>
      </AdminModal>
    )
  }

  const paidTotal = paymentsService.getBookingPaid(booking.id)
  const balance = paymentsService.getBookingBalance(booking)

  const canAccept = booking.status === 'pending'
  const canReject = booking.status === 'pending'
  const canReschedule = booking.status === 'pending' || booking.status === 'confirmed'
  const canComplete = booking.status === 'confirmed'
  const canCancel = booking.status === 'pending' || booking.status === 'confirmed'
  const canPay = (booking.status === 'confirmed' || booking.status === 'completed') && balance > 0
  const suggestion = paymentsService.suggestPayment(booking)
  const receiptPayment = receipt ? payments.find((p) => p.id === receipt.id) : null
  const paidState = paymentsService.getBookingPaymentState(booking.id)
  const refundChoice = paidTotal > 0 ? (
    <label className="bk-refund-choice" htmlFor="refund-deposit">
      <input
        id="refund-deposit"
        type="checkbox"
        checked={refundPaid}
        onChange={(e) => setRefundPaid(e.target.checked)}
      />
      <span>
        Refund the {formatCedis(paidTotal)} {paidState === 'deposit_paid' ? 'deposit' : 'paid'}
        <small>Untick to keep the money (for example, a late cancellation).</small>
      </span>
    </label>
  ) : null

  function finish(message) {
    onChanged(message)
    onClose()
  }

  function handleAccept() {
    // Don't double-book: another confirmed booking may already hold the slot.
    const clashes = slotsService.findClashes(booking)
    if (clashes.length) {
      setClashMessage(`${clashes[0].clientName}'s confirmed booking already holds this time. Reschedule this request to a free slot, or reject it.`)
      return
    }
    bookingsService.update(id, { status: 'confirmed' })
    demoTour.markDone('accept')
    finish(`Accepted ${booking.clientName}'s booking.`)
  }

  function handleReject(e) {
    e.preventDefault()
    const reason = rejectReason.trim()
    if (!reason) return
    bookingsService.update(id, { status: 'rejected', rejectionReason: reason })
    if (refundPaid && paidTotal > 0) paymentsService.refundBookingPayments(id, `Booking rejected: ${reason}`)
    finish(`Rejected ${booking.clientName}'s booking.`)
  }

  function handleReschedule(e) {
    e.preventDefault()
    if (!newDate || newSlotIds.length === 0) return
    const slot = slotsService.getSettings().slots.find((s) => s.id === newSlotIds[0])
    bookingsService.update(id, {
      date: newDate,
      slotIds: newSlotIds,
      time: slot?.start || booking.time,
    })
    finish(`Rescheduled ${booking.clientName}'s booking to ${formatDate(newDate)} (${slot?.label || ''}).`)
  }

  function handleCancel() {
    bookingsService.update(id, { status: 'cancelled' })
    if (refundPaid && paidTotal > 0) paymentsService.refundBookingPayments(id, 'Booking cancelled')
    try {
      notificationsService.add({
        type: 'booking_cancelled',
        message: `${booking.clientName}'s ${booking.package} shoot on ${shortDate(booking.date)} was cancelled`,
        targetType: 'booking',
        targetId: booking.id,
      })
    } catch { /* ignore */ }
    finish(`Cancelled ${booking.clientName}'s booking.`)
  }

  function openPayment() {
    setPayForm({ amount: String(suggestion.suggested), method: 'momo', day: today })
    setPayError('')
    setSavedNote('')
    setAction('payment')
  }

  function setPayAmount(value) {
    setPayForm((f) => ({ ...f, amount: String(value) }))
    setPayError('')
  }

  function setPayMethod(method) {
    setPayForm((f) => ({ ...f, method }))
    setPayError('')
  }

  // Arrow keys move the choice between the method buttons (radio group).
  function handleMethodKey(e) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const i = METHOD_KEYS.indexOf(payForm.method)
    const next = METHOD_KEYS[(i + step + METHOD_KEYS.length) % METHOD_KEYS.length]
    setPayMethod(next)
    e.currentTarget.querySelector(`[data-method="${next}"]`)?.focus()
  }

  function handlePayChange(e) {
    const { name, value } = e.target
    setPayForm((f) => ({ ...f, [name]: value }))
    setPayError('')
  }

  function handleRecordPayment(e) {
    e.preventDefault()
    let created
    try {
      created = paymentsService.recordPayment({ bookingId: id, ...payForm })
    } catch (err) {
      setPayError(err.message)
      return
    }
    const what = created.status === 'deposit_paid' ? `a ${formatCedis(created.amount)} deposit` : formatCedis(created.amount)
    try {
      notificationsService.add({
        type: 'payment_received',
        message: `${booking.clientName} paid ${what} by ${METHOD_LABEL[created.method]}`,
        targetType: 'payment',
        targetId: created.id,
      })
    } catch { /* ignore */ }
    demoTour.markDone('payment')
    onChanged(`Recorded ${formatCedis(created.amount)} from ${booking.clientName}.`)
    setSavedNote(`${formatCedis(created.amount)} ${METHOD_LABEL[created.method] || created.method} recorded`)
    setTab('payments') // the new payment, Paid and Balance are right there
    setAction(null)
  }

  // Tabs: arrow keys move between Details and Payments.
  function onTabKey(e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const next = e.key === 'Home' ? 'details' : e.key === 'End' ? 'payments' : (tab === 'details' ? 'payments' : 'details')
    setTab(next)
    tabRefs[next].current?.focus()
  }

  function handleComplete() {
    bookingsService.update(id, { status: 'completed' })
    finish(`Marked ${booking.clientName}'s booking as completed.`)
  }

  return (
    <AdminModal onClose={onClose} labelledBy="booking-detail-title" size="wide">
      <div className="admin-modal-panel">
        <header className={`admin-modal-header${action === 'payment' ? ' rp-header' : ''}`}>
          {action === 'payment' ? (
            <div className="rp-head">
              <span className="rp-head-label">Record payment ·</span>{' '}
              <h2 id="booking-detail-title">{booking.clientName}</h2>
            </div>
          ) : (
            <div>
              <p className="admin-modal-eyebrow">Booking · {booking.id}</p>
              <h2 id="booking-detail-title">{booking.clientName}</h2>
              <div className="admin-modal-subhead bk-badges">
                <BookingStatusBadge status={booking.status} />
                {(booking.status === 'pending' || booking.status === 'confirmed' || booking.status === 'completed') && (
                  <PaymentStateBadge state={paymentsService.getBookingPaymentState(booking.id)} />
                )}
              </div>
            </div>
          )}
          <button type="button" className="booking-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        {!action && (
          <>
            <div className="bd-tabs" role="tablist" aria-label="Booking sections" onKeyDown={onTabKey}>
              {[['details', 'Details'], ['payments', `Payments (${payments.length})`]].map(([key, label]) => (
                <button
                  key={key}
                  ref={tabRefs[key]}
                  type="button"
                  role="tab"
                  id={`bd-tab-${key}`}
                  aria-selected={tab === key}
                  aria-controls={`bd-panel-${key}`}
                  tabIndex={tab === key ? 0 : -1}
                  className={`bd-tab${tab === key ? ' is-on' : ''}`}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div id="bd-panel-details" role="tabpanel" aria-labelledby="bd-tab-details" className="bd-panel" hidden={tab !== 'details'}>
              <dl className="bd-list">
                <dt className="bd-group">Shoot</dt><dd className="bd-group" aria-hidden="true" />
                <dt>Package</dt><dd>{booking.package}</dd>
                <dt>Date</dt><dd>{formatDate(booking.date)}</dd>
                <dt>Time</dt><dd>{slotLabelFor(booking.slotIds) || booking.time}</dd>
                <dt>Location</dt><dd>{booking.location}</dd>
                <dt className="bd-group">Client</dt><dd className="bd-group" aria-hidden="true" />
                <dt>Phone</dt>
                <dd className="bd-phone">
                  <a href={`tel:${booking.phone.replace(/\s+/g, '')}`}>{booking.phone}</a>
                  <a className="booking-whatsapp" href={whatsappHref(booking.phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                </dd>
                <dt>Email</dt>
                <dd>{booking.email ? <a href={`mailto:${booking.email}`}>{booking.email}</a> : <span className="muted">—</span>}</dd>
                <dt className="bd-group">Notes</dt><dd className="bd-group" aria-hidden="true" />
                <dt className="bd-sr">Notes</dt><dd className={`bd-wide${booking.notes ? '' : ' muted'}`}>{booking.notes || '—'}</dd>
                {booking.rejectionReason && (
                  <>
                    <dt className="bd-group">Rejection reason</dt><dd className="bd-group" aria-hidden="true" />
                    <dt className="bd-sr">Reason</dt><dd className="bd-wide">{booking.rejectionReason}</dd>
                  </>
                )}
              </dl>
            </div>

            <div id="bd-panel-payments" role="tabpanel" aria-labelledby="bd-tab-payments" className="bd-panel" hidden={tab !== 'payments'}>
              {savedNote && <p className="booking-saved-note" role="status"><span aria-hidden="true">✓</span> {savedNote}</p>}
              <div className="payment-totals">
                <div><span>Total</span><strong>{formatCedis(booking.totalAmount)}</strong></div>
                <div><span>Paid</span><strong>{formatCedis(paidTotal)}</strong></div>
                <div className={balance > 0 ? 'balance-outstanding' : 'balance-cleared'}><span>Balance</span><strong>{formatCedis(balance)}</strong></div>
              </div>
              {payments.length === 0 ? (
                <p className="muted">No payments recorded yet.</p>
              ) : (
                <table className="payment-table">
                  <thead>
                    <tr><th scope="col">Date</th><th scope="col">Method</th><th scope="col" className="pt-amount">Amount</th><th scope="col"><span className="bd-sr">Receipt</span></th></tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => {
                      const type = paymentType(p, payments)
                      const off = p.status === 'refunded' || p.status === 'failed'
                      return (
                        <tr key={p.id} className={off ? 'is-off' : ''}>
                          <td className="pt-date">{formatPaymentDate(p.date)}</td>
                          <td className="pt-method">{METHOD_LABEL[p.method] || p.method} <span className="pt-type">· {type}</span></td>
                          <td className="pt-amount">{formatCedis(p.amount)}</td>
                          <td className="pt-receipt">
                            {p.status !== 'failed' && (
                              <button type="button" className="payment-list-receipt" aria-label={`Receipt for ${formatCedis(p.amount)} on ${formatPaymentDate(p.date)}`} onClick={(e) => setReceipt({ id: p.id, container: e.currentTarget.closest('dialog') })}>
                                Receipt
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {clashMessage && <p className="form-error booking-clash" role="alert">{clashMessage}</p>}
            <footer className="admin-modal-actions">
              {canAccept && (
                <button type="button" className="btn btn-primary" onClick={handleAccept}>
                  Accept
                </button>
              )}
              {canPay && (
                <button type="button" className="btn btn-primary" onClick={openPayment}>
                  Record payment
                </button>
              )}
              {canReject && (
                <button type="button" className="btn btn-secondary" onClick={() => setAction('reject')}>
                  Reject
                </button>
              )}
              {canReschedule && (
                <button type="button" className="btn btn-secondary" onClick={() => setAction('reschedule')}>
                  Reschedule
                </button>
              )}
              {canComplete && (
                <button type="button" className="btn btn-secondary" onClick={handleComplete}>
                  Mark complete
                </button>
              )}
              {canCancel && (
                <button type="button" className="btn btn-danger" onClick={() => setAction('cancel')}>
                  Cancel booking
                </button>
              )}
              {!canAccept && !canPay && !canReject && !canReschedule && !canComplete && !canCancel && (
                <p className="muted">No actions available for this status.</p>
              )}
            </footer>
          </>
        )}

        {action === 'payment' && (
          <form className="rp-form" onSubmit={handleRecordPayment} noValidate>
            <div className="rp-rows">
              <label className="rp-label" htmlFor="pay-amount">Amount</label>
              <div className="rp-field">
                <div className="rp-amount">
                  <span className="rp-amount-prefix" aria-hidden="true">GH₵</span>
                  <input
                    id="pay-amount"
                    name="amount"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={payForm.amount}
                    onChange={handlePayChange}
                    aria-describedby="pay-amount-hint"
                  />
                </div>
                <p id="pay-amount-hint" className="rp-hint">
                  Owed {formatCedis(suggestion.balance)} ·{' '}
                  <button type="button" className="rp-hint-link" onClick={() => setPayAmount(suggestion.balance)}>use full balance</button>
                  {paidTotal === 0 && suggestion.deposit > 0 && suggestion.deposit < suggestion.balance && (
                    <>
                      {' '}·{' '}
                      <button type="button" className="rp-hint-link" onClick={() => setPayAmount(suggestion.deposit)}>
                        deposit {formatCedis(suggestion.deposit)}
                      </button>
                    </>
                  )}
                </p>
              </div>

              <span className="rp-label" id="pay-method-label">Method</span>
              <div className="rp-field">
                <div className="rp-chips" role="radiogroup" aria-labelledby="pay-method-label" onKeyDown={handleMethodKey}>
                  {METHOD_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={payForm.method === key}
                      tabIndex={payForm.method === key ? 0 : -1}
                      className={`rp-chip${payForm.method === key ? ' is-on' : ''}`}
                      data-method={key}
                      onClick={() => setPayMethod(key)}
                    >
                      {METHOD_LABEL[key]}
                    </button>
                  ))}
                </div>
              </div>

              <label className="rp-label" htmlFor="pay-day">Date paid</label>
              <div className="rp-field">
                <input
                  id="pay-day"
                  name="day"
                  type="date"
                  className="rp-date"
                  max={today}
                  value={payForm.day}
                  onChange={handlePayChange}
                />
              </div>
            </div>
            {payError && <p className="form-error rp-error" role="alert">{payError}</p>}
            <div className="admin-modal-actions rp-actions">
              <button type="button" className="rp-back" onClick={() => setAction(null)}>
                Back
              </button>
              <button type="submit" className="btn btn-primary">
                Save payment
              </button>
            </div>
          </form>
        )}

        {action === 'reject' && (
          <form className="booking-action-form" onSubmit={handleReject}>
            <h3>Reject booking</h3>
            <p className="muted">
              Add a short reason. It&rsquo;s saved on the booking so you can share it with the client.
            </p>
            <div className="form-field">
              <label htmlFor="reject-reason">Reason *</label>
              <textarea
                id="reject-reason"
                rows="4"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="E.g. Already fully booked that weekend."
                required
              />
            </div>
            {refundChoice}
            <div className="admin-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setAction(null)}>
                Back
              </button>
              <button type="submit" className="btn btn-danger" disabled={!rejectReason.trim()}>
                Confirm rejection
              </button>
            </div>
          </form>
        )}

        {action === 'reschedule' && (
          <form className="booking-action-form" onSubmit={handleReschedule}>
            <h3>Reschedule booking</h3>
            <p className="muted">
              Pick a new date and slot. {booking.package} needs {slotsNeeded} consecutive slot{slotsNeeded === 1 ? '' : 's'}.
            </p>
            <MonthCalendar
              month={monthView.month}
              year={monthView.year}
              onMonthChange={setMonthView}
              selectedDate={newDate}
              onSelectDate={(iso) => {
                setNewDate(iso)
                setNewSlotIds([])
              }}
              dateMeta={rescheduleDateMeta}
              compact
            />
            {newDate && (
              <div className="slot-picker-wrap">
                <h4 className="slot-picker-label">Available on {formatDate(newDate)}</h4>
                {rescheduleRuns.length === 0 ? (
                  <p className="muted">No {slotsNeeded}-slot runs free on this date.</p>
                ) : (
                  <div className="slot-picker">
                    {rescheduleRuns.map((run) => {
                      const picked = newSlotIds.join(',') === run.slotIds.join(',')
                      return (
                        <button
                          key={run.startSlot.id}
                          type="button"
                          className={`slot-pick${picked ? ' is-picked' : ''}`}
                          onClick={() => setNewSlotIds(run.slotIds)}
                        >
                          {run.label}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            <div className="admin-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setAction(null)}>
                Back
              </button>
              <button type="submit" className="btn btn-primary" disabled={!newDate || newSlotIds.length === 0}>
                Save new slot
              </button>
            </div>
          </form>
        )}

        {action === 'cancel' && (
          <div className="booking-action-form">
            <h3>Cancel this booking?</h3>
            <p>
              This marks <strong>{booking.clientName}</strong>&rsquo;s booking as cancelled and
              frees its time slots. Let the client know yourself; the demo doesn&rsquo;t send messages.
            </p>
            {refundChoice}
            <div className="admin-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setAction(null)}>
                No, keep it
              </button>
              <button type="button" className="btn btn-danger" onClick={handleCancel}>
                Yes, cancel booking
              </button>
            </div>
          </div>
        )}
      </div>
      {receiptPayment && (
        <PaymentReceiptModal
          payment={receiptPayment}
          booking={booking}
          onClose={() => setReceipt(null)}
          container={receipt.container}
        />
      )}
    </AdminModal>
  )
}
