import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import useDialogFocus from './useDialogFocus.js'
import * as paymentsService from '../../services/paymentsService.js'
import * as studioProfile from '../../services/studioProfileService.js'
import { formatCedis, METHOD_LABEL, fromIsoDate } from '../../utils/adminFormat.js'

// Payment timestamps are full ISO times; shoot dates are 'YYYY-MM-DD'.
function formatDate(iso) {
  const d = iso.length === 10 ? fromIsoDate(iso) : new Date(iso)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
function formatDateTime(iso) {
  const d = new Date(iso)
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

// `container`: where the receipt is placed. By default the page body; the
// booking window passes its own <dialog>, because a modal dialog makes the
// rest of the page unclickable.
export default function PaymentReceiptModal({ payment, booking, onClose, container = null }) {
  const ref = useRef(null)
  const sheetRef = useRef(null)
  // Focus goes into the receipt and returns to "View receipt" on close.
  useDialogFocus(sheetRef)
  const paidForBooking = booking ? paymentsService.getBookingPaid(booking.id) : 0
  const balance = paymentsService.getBookingBalance(booking)
  const profile = studioProfile.getProfile()

  useEffect(() => {
    // preventDefault: Escape closes only the receipt, not a dialog under it.
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); onClose() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  function handleBackdrop(e) {
    if (e.target === ref.current) onClose()
  }

  function handlePrint() {
    window.print()
  }

  return createPortal(
    <div className={`receipt-overlay${container ? ' receipt-overlay--nested' : ''}`} ref={ref} onClick={handleBackdrop} role="dialog" aria-modal="true" aria-labelledby="receipt-title">
      <div className="receipt-sheet" ref={sheetRef} tabIndex={-1}>
        <div className="receipt-print-area">
          <header className="receipt-head">
            <h2 id="receipt-title">{profile.name}</h2>
            <p>Photography{profile.address ? ` · ${profile.address}` : ''}</p>
            {(profile.email || profile.phone) && (
              <p className="receipt-head-contact">
                {[profile.email, profile.phone].filter(Boolean).join(' · ')}
              </p>
            )}
          </header>

          <div className="receipt-meta">
            <div>
              <p className="receipt-meta-label">Receipt no.</p>
              <p className="receipt-meta-value">{payment.reference || payment.id}</p>
            </div>
            <div>
              <p className="receipt-meta-label">Issued</p>
              <p className="receipt-meta-value">{formatDateTime(payment.date)}</p>
            </div>
          </div>

          <section className="receipt-section">
            <h3>Billed to</h3>
            {booking ? (
              <>
                <p className="receipt-strong">{booking.clientName}</p>
                <p>{booking.phone}</p>
                {booking.email && <p>{booking.email}</p>}
              </>
            ) : (
              <p className="muted">Linked booking no longer available.</p>
            )}
          </section>

          <section className="receipt-section">
            <h3>Shoot</h3>
            {booking ? (
              <>
                <p><strong>{booking.package}</strong> · {formatDate(booking.date)}</p>
                <p>{booking.location}</p>
              </>
            ) : (
              <p className="muted">—</p>
            )}
          </section>

          <table className="receipt-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Method</th>
                <th className="receipt-amount">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  {booking?.package || 'Payment'} — {payment.status === 'refunded' ? 'REFUNDED' : payment.status === 'deposit_paid' ? 'Deposit' : payment.status === 'paid' ? 'Payment' : 'Not paid'}
                  {payment.note && <div className="receipt-table-sub">{payment.note}</div>}
                </td>
                <td>{METHOD_LABEL[payment.method] || payment.method}</td>
                <td className="receipt-amount">{formatCedis(payment.amount)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colSpan="2">Booking total</td>
                <td className="receipt-amount">{formatCedis(booking?.totalAmount || 0)}</td>
              </tr>
              <tr>
                <td colSpan="2">Paid to date</td>
                <td className="receipt-amount">{formatCedis(paidForBooking)}</td>
              </tr>
              <tr>
                <td colSpan="2"><strong>Balance remaining</strong></td>
                <td className="receipt-amount"><strong>{formatCedis(balance)}</strong></td>
              </tr>
            </tfoot>
          </table>

          <footer className="receipt-foot">
            <p>Thank you for choosing {profile.name}.</p>
            <p className="muted">This receipt was generated electronically — no signature required.</p>
          </footer>
        </div>

        <div className="receipt-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" onClick={handlePrint}>Print receipt</button>
        </div>
      </div>
    </div>,
    container || document.body,
  )
}
