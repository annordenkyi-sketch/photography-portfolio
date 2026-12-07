import { useEffect, useRef } from 'react'
import { formatCedis, depositFor } from '../../data/packages.js'
import { openReceipt } from './receipt.js'

// Step 4: the deposit is paid (with a reference and a receipt), or the
// visitor chose "Pay later" (the booking is held as pending, unpaid).
export default function BookingSuccess({ booking, payment, pkg, slotLabel, studio, onClose }) {
  const headingRef = useRef(null)
  useEffect(() => { headingRef.current?.focus() }, [])
  const date = new Date(`${booking.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const balance = Math.max(0, booking.totalAmount - (payment?.amount || 0))

  return (
    <div className="bk2-body bk2-done bk-confirm bkx-success">
      <svg className="bk-check" viewBox="0 0 52 52" width="56" height="56" aria-hidden="true">
        <circle className="bk-check-ring" cx="26" cy="26" r="24" fill="none" />
        <path className="bk-check-mark" fill="none" d="M15 27 l7 7 l15 -16" />
      </svg>
      <h3 ref={headingRef} tabIndex={-1}>{payment ? 'Deposit paid — your date is held' : 'Booking received'}</h3>
      <div className="bk-confirm-body">
        <p className="bk2-done-text">
          {payment
            ? 'Thank you. I’ll confirm your booking within 48 hours. Keep your reference for any questions.'
            : 'Your booking is saved as pending and unpaid. Pay the deposit later — I’ll be in touch within 48 hours to confirm.'}
        </p>
        <dl className="bk2-recap">
          {payment && <div><dt>Reference</dt><dd className="bkx-ref">{payment.reference}</dd></div>}
          {payment && <div><dt>Amount paid</dt><dd>{formatCedis(payment.amount)}</dd></div>}
          {payment && <div><dt>Balance due</dt><dd>{formatCedis(balance)} on the shoot day</dd></div>}
          {!payment && <div><dt>Deposit to pay later</dt><dd>{formatCedis(depositFor(booking.totalAmount))}</dd></div>}
          <div><dt>Package</dt><dd>{pkg.name}</dd></div>
          <div><dt>Date</dt><dd>{date}</dd></div>
          <div><dt>Time</dt><dd>{slotLabel}</dd></div>
          <div><dt>Location</dt><dd>{booking.location}</dd></div>
        </dl>
        <div className="bkx-done-actions">
          {payment && (
            <button
              type="button"
              className="bkx-secondary bk-press"
              onClick={() => openReceipt({ booking, payment, pkgName: pkg.name, slotLabel, studio })}
            >
              Download receipt
            </button>
          )}
          <button type="button" className="bk2-confirm bk-press" onClick={onClose}>Back to site</button>
        </div>
      </div>
    </div>
  )
}
