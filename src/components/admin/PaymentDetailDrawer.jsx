import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { PaymentStatusBadge } from './StatusBadge.jsx'
import PaymentReceiptModal from './PaymentReceiptModal.jsx'
import useDialogFocus from './useDialogFocus.js'
import * as bookingsService from '../../services/bookingsService.js'
import * as paymentsService from '../../services/paymentsService.js'
import { useDemoData } from '../../services/demoStorage.js'
import { formatCedis, METHOD_LABEL, fromIsoDate } from '../../utils/adminFormat.js'

// Payment timestamps are full ISO times; shoot dates are 'YYYY-MM-DD'.
function formatDateTime(iso) {
  const d = new Date(iso)
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}
function shootDate(iso) {
  return fromIsoDate(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

// Payment side panel, laid out like a receipt: the amount in the middle,
// then plain label–value rows (the details), then the booking's balance as a
// short sum. One visual style throughout. Slides in from the right on
// desktop and up from the bottom as a sheet on phones.
export default function PaymentDetailDrawer({ paymentId, onClose }) {
  // Re-read whenever payments change (a refund here updates it at once).
  const { payment, booking } = useDemoData(() => {
    const pay = paymentsService.getAll().find((p) => p.id === paymentId) || null
    return { payment: pay, booking: pay ? bookingsService.getById(pay.bookingId) : null }
  })
  const [refunding, setRefunding] = useState(false)
  const [refundReason, setRefundReason] = useState('')
  const [showReceipt, setShowReceipt] = useState(false)
  const panelRef = useRef(null)
  const reasonRef = useRef(null)
  const refundLinkRef = useRef(null)
  const receiptBtnRef = useRef(null)
  const lastRefunding = useRef(refunding)
  // Keyboard focus follows the refund form: into the reason box when it
  // opens; back to Refund (or View receipt once refunded) when it closes.
  // Only on a real change (not on open, nor React's development re-run).
  useEffect(() => {
    if (lastRefunding.current === refunding) return
    lastRefunding.current = refunding
    if (refunding) reasonRef.current?.focus()
    else (refundLinkRef.current || receiptBtnRef.current)?.focus()
  }, [refunding])
  // Focus goes into the panel, stays there (unless the receipt is on top),
  // and returns to the payment row when it closes.
  useDialogFocus(panelRef, !showReceipt)

  // Lock body scroll while open
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // Escape closes the panel — unless the receipt is open on top of it, in
  // which case Escape closes only the receipt (it has its own handler).
  useEffect(() => {
    if (showReceipt) return undefined
    function onKey(e) { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, showReceipt])

  // The payment can vanish while the panel is open (demo reset in another
  // tab, the daily sample refresh): close properly instead of staying as an
  // invisible panel that still locks the page.
  useEffect(() => {
    if (!payment) onClose()
  }, [payment, onClose])

  if (!payment) return null

  const refunded = payment.status === 'refunded'
  // An online attempt that didn't go through: no money was taken.
  const failed = payment.status === 'failed'
  const FAIL_REASON = { declined: 'Card declined', timeout: 'MoMo approval timed out', invalid: 'Payment details not accepted' }
  const paid = booking ? paymentsService.getBookingPaid(booking.id) : 0
  const balance = paymentsService.getBookingBalance(booking)
  // Same rule as the Dashboard's outstanding total: cancelled or rejected
  // bookings are never owed, a pending request isn't owed yet.
  const balanceNote = !booking ? null
    : booking.status === 'cancelled' ? { text: `${formatCedis(balance)} · Booking cancelled`, tone: 'pr-quiet' }
      : booking.status === 'rejected' ? { text: `${formatCedis(balance)} · Request rejected`, tone: 'pr-quiet' }
        : booking.status === 'pending' && balance > 0 && paid === 0 ? { text: `${formatCedis(balance)} · Not due yet`, tone: 'pr-quiet' }
          : balance > 0 ? { text: `${formatCedis(balance)} still owed`, tone: 'pr-owed' }
            : { text: `${formatCedis(0)} · Cleared`, tone: 'pr-cleared' }

  function handleRefund(e) {
    e.preventDefault()
    if (!refundReason.trim()) return
    paymentsService.refund(payment.id, refundReason.trim())
    setRefunding(false)
    setRefundReason('')
  }

  return createPortal(
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        className="payment-drawer"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pr-heading pdd-title"
      >
        <header className="pr-top">
          <p id="pr-heading" className="pr-heading">{refunded ? 'Refunded payment' : failed ? 'Failed payment' : 'Payment'}</p>
          <button
            type="button"
            className="booking-modal-close"
            onClick={onClose}
            aria-label="Close payment details"
          >×</button>
        </header>

        <div className="payment-drawer-body pr-body">
          <div className="pr-amount-block">
            <p id="pdd-title" className="pr-amount">{formatCedis(payment.amount)}</p>
            <PaymentStatusBadge status={payment.status} />
            <p className="pr-received">{failed ? 'Failed attempt' : 'Received'} {formatDateTime(payment.date)}</p>
          </div>

          <dl className="pr-rows pr-details">
            {booking && (<><dt>Client</dt><dd>{booking.clientName}</dd></>)}
            {booking && (<><dt>Booking</dt><dd>{booking.package} · {shootDate(booking.date)}</dd></>)}
            <dt>Method</dt><dd>{METHOD_LABEL[payment.method] || payment.method}</dd>
            <dt>Reference</dt><dd className="pr-num">{payment.reference || payment.id}</dd>
            {payment.note && (<><dt>Note</dt><dd>{payment.note}</dd></>)}
            {failed && (<><dt>Reason</dt><dd>{FAIL_REASON[payment.failureReason] || 'Not completed'} · no money was taken</dd></>)}
            {refunded && (<><dt>Refunded</dt><dd>{payment.refundedAt ? formatDateTime(payment.refundedAt) : 'Yes'}</dd></>)}
            {refunded && payment.refundReason && (<><dt>Reason</dt><dd>{payment.refundReason}</dd></>)}
          </dl>

          {booking && (
            <>
              <dl className="pr-rows pr-sum">
                <dt>Booking total</dt><dd>{formatCedis(booking.totalAmount)}</dd>
                <dt>Paid so far</dt><dd>{formatCedis(paid)}</dd>
                <dt className="pr-sum-total">Balance</dt>
                <dd className={`pr-sum-total ${balanceNote.tone}`}>{balanceNote.text}</dd>
              </dl>
              <Link to={`/admin/bookings?open=${booking.id}&tab=payments`} className="pr-open-booking" onClick={onClose}>
                Open booking <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
        </div>

        {refunding ? (
          <form className="payment-drawer-refund" onSubmit={handleRefund}>
            <label htmlFor="refund-reason">Why is this payment being refunded?</label>
            <textarea
              id="refund-reason"
              ref={reasonRef}
              rows="3"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="E.g. Shoot cancelled by the client."
              required
            />
            <p className="muted">The balance on the booking goes back up by {formatCedis(payment.amount)}.</p>
            <div className="payment-drawer-refund-actions">
              <button type="button" className="btn btn-secondary" onClick={() => { setRefunding(false); setRefundReason('') }}>
                Back
              </button>
              <button type="submit" className="btn btn-danger" disabled={!refundReason.trim()}>
                Refund {formatCedis(payment.amount)}
              </button>
            </div>
          </form>
        ) : (
          <footer className="payment-drawer-footer">
            {!refunded && !failed && (
              <button type="button" className="pd-refund-link" ref={refundLinkRef} onClick={() => setRefunding(true)}>
                Refund
              </button>
            )}
            {failed ? (
              <button type="button" className="btn btn-secondary" ref={receiptBtnRef} onClick={onClose}>Close</button>
            ) : (
              <button type="button" className="btn btn-primary" ref={receiptBtnRef} onClick={() => setShowReceipt(true)}>
                View receipt
              </button>
            )}
          </footer>
        )}

        {showReceipt && (
          <PaymentReceiptModal
            payment={payment}
            booking={booking}
            onClose={() => setShowReceipt(false)}
          />
        )}
      </aside>
    </>,
    document.body,
  )
}
