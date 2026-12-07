import { useMemo, useState } from 'react'
import AdminModal from './AdminModal.jsx'
import MonthCalendar from './MonthCalendar.jsx'
import { BookingStatusBadge, PaymentStatusBadge } from './StatusBadge.jsx'
import PaymentReceiptModal from './PaymentReceiptModal.jsx'
import * as bookingsService from '../../services/bookingsService.js'
import * as paymentsService from '../../services/paymentsService.js'
import * as slotsService from '../../services/slotsService.js'
import * as notificationsService from '../../services/notificationsService.js'
import * as demoTour from '../../services/demoTour.js'
import { useDemoData } from '../../services/demoStorage.js'
import { toIsoDate } from './MonthCalendar.jsx'
import { formatCedis, METHOD_LABEL, fromIsoDate } from '../../utils/adminFormat.js'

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

export default function BookingDetailModal({ id, onClose, onChanged }) {
  // Re-read after every change (a payment recorded here, or anywhere else).
  const { booking, payments } = useDemoData(() => {
    const b = bookingsService.getById(id)
    return { booking: b, payments: b ? paymentsService.getByBookingId(id) : [] }
  })
  const [action, setAction] = useState(null) // null | 'reject' | 'reschedule' | 'cancel' | 'payment'
  const [payForm, setPayForm] = useState({ amount: '', method: 'momo', day: '' })
  const [payError, setPayError] = useState('')
  const [receipt, setReceipt] = useState(null) // { id, container } of the receipt on show
  const [today] = useState(() => toIsoDate(new Date()))
  const [savedNote, setSavedNote] = useState('') // shown in the window after a payment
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
    const note = `Recorded ${formatCedis(created.amount)} from ${booking.clientName}.`
    onChanged(note)
    setSavedNote(note)
    setAction(null) // back to the details, where Paid and Balance now show it
  }

  function handleComplete() {
    bookingsService.update(id, { status: 'completed' })
    finish(`Marked ${booking.clientName}'s booking as completed.`)
  }

  return (
    <AdminModal onClose={onClose} labelledBy="booking-detail-title" size="wide">
      <div className="admin-modal-panel">
        <header className="admin-modal-header">
          <div>
            <p className="admin-modal-eyebrow">Booking · {booking.id}</p>
            <h2 id="booking-detail-title">{booking.clientName}</h2>
            <div className="admin-modal-subhead">
              <BookingStatusBadge status={booking.status} />
            </div>
          </div>
          <button type="button" className="booking-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        {!action && (
          <>
            {savedNote && <p className="booking-saved-note" role="status">{savedNote}</p>}
            <div className="booking-detail-grid">
              <section className="booking-detail-section">
                <h3>Contact</h3>
                <dl className="booking-detail-dl">
                  <dt>Phone</dt>
                  <dd>
                    <a href={`tel:${booking.phone.replace(/\s+/g, '')}`}>{booking.phone}</a>
                    <a
                      className="booking-whatsapp"
                      href={whatsappHref(booking.phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp
                    </a>
                  </dd>
                  <dt>Email</dt>
                  <dd>
                    {booking.email ? (
                      <a href={`mailto:${booking.email}`}>{booking.email}</a>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </dd>
                </dl>
              </section>

              <section className="booking-detail-section">
                <h3>Shoot</h3>
                <dl className="booking-detail-dl">
                  <dt>Package</dt>
                  <dd>{booking.package}</dd>
                  <dt>Date</dt>
                  <dd>{formatDate(booking.date)}</dd>
                  <dt>Slot</dt>
                  <dd>{slotLabelFor(booking.slotIds) || booking.time}</dd>
                  <dt>Location</dt>
                  <dd>{booking.location}</dd>
                </dl>
              </section>

              <section className="booking-detail-section booking-detail-section--full">
                <h3>Notes</h3>
                <p className={booking.notes ? '' : 'muted'}>{booking.notes || '—'}</p>
                {booking.rejectionReason && (
                  <>
                    <h3 className="booking-reject-heading">Rejection reason</h3>
                    <p>{booking.rejectionReason}</p>
                  </>
                )}
              </section>

              <section className="booking-detail-section booking-detail-section--full payment-summary">
                <h3>Payment summary</h3>
                <div className="payment-totals">
                  <div>
                    <span>Total</span>
                    <strong>{formatCedis(booking.totalAmount)}</strong>
                  </div>
                  <div>
                    <span>Paid</span>
                    <strong>{formatCedis(paidTotal)}</strong>
                  </div>
                  <div className={balance > 0 ? 'balance-outstanding' : 'balance-cleared'}>
                    <span>Balance</span>
                    <strong>{formatCedis(balance)}</strong>
                  </div>
                </div>
                {payments.length === 0 ? (
                  <p className="muted">No payments recorded yet.</p>
                ) : (
                  <ul className="payment-list">
                    {payments.map((p) => (
                      <li key={p.id}>
                        <span className="payment-list-date">{formatPaymentDate(p.date)}</span>
                        <span className="payment-list-method">{METHOD_LABEL[p.method] || p.method}</span>
                        <span className="payment-list-amount">{formatCedis(p.amount)}</span>
                        <PaymentStatusBadge status={p.status} />
                        <button type="button" className="payment-list-receipt" onClick={(e) => setReceipt({ id: p.id, container: e.currentTarget.closest('dialog') })}>
                          Receipt
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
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
          <form className="booking-action-form" onSubmit={handleRecordPayment} noValidate>
            <h3>Record payment</h3>
            <p className="muted">
              Money you received from {booking.clientName}. It shows on the booking, in Payments and on the Dashboard.
            </p>
            <div className="booking-pay-grid">
              <div className="form-field">
                <label htmlFor="pay-amount">Amount (GH₵)</label>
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
                <p id="pay-amount-hint" className="booking-pay-hint">
                  Balance {formatCedis(suggestion.balance)}
                  {suggestion.deposit > 0 && suggestion.deposit < suggestion.balance ? ` · deposit ${formatCedis(suggestion.deposit)}` : ''}
                </p>
              </div>
              <div className="form-field">
                <label htmlFor="pay-method">Method</label>
                <select id="pay-method" name="method" value={payForm.method} onChange={handlePayChange}>
                  {Object.entries(METHOD_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="pay-day">Date paid</label>
                <input
                  id="pay-day"
                  name="day"
                  type="date"
                  max={today}
                  value={payForm.day}
                  onChange={handlePayChange}
                />
              </div>
            </div>
            {payError && <p className="form-error" role="alert">{payError}</p>}
            <div className="admin-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setAction(null)}>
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
