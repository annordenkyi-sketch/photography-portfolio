import { useEffect, useRef } from 'react'
import { DEPOSIT_PERCENT, formatCedis, depositFor } from '../../data/packages.js'

// Step 2: what's booked, the deposit and the balance, then Pay or Pay later.
// Placeholder cancellation wording — the studio can change it here.
export const CANCELLATION_NOTE = 'Deposits are refundable up to 14 days before the shoot; after that they hold your date.'

export default function DepositReview({ booking, pkg, slotLabel, location, onBack, onPay, onPayLater }) {
  const headingRef = useRef(null)
  useEffect(() => { headingRef.current?.focus() }, [])
  const deposit = depositFor(booking.totalAmount)
  const balance = Math.max(0, booking.totalAmount - deposit)
  const date = new Date(`${booking.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <>
      <div className="bk2-body bkx-review">
        <h3 ref={headingRef} tabIndex={-1} className="bkx-step-title pk-sr-only">Review your booking and deposit</h3>
        <dl className="bk2-recap">
          <div><dt>Package</dt><dd>{pkg.name}</dd></div>
          <div><dt>Date</dt><dd>{date}</dd></div>
          <div><dt>Time</dt><dd>{slotLabel}</dd></div>
          <div><dt>Location</dt><dd>{location}</dd></div>
        </dl>
        <dl className="bkx-sum">
          <div><dt>Total price</dt><dd>{formatCedis(booking.totalAmount)}</dd></div>
          <div className="bkx-sum-deposit"><dt>Deposit ({DEPOSIT_PERCENT}%)</dt><dd>{formatCedis(deposit)}</dd></div>
          <div><dt>Balance on the shoot day</dt><dd>{formatCedis(balance)}</dd></div>
        </dl>
        <p className="bkx-note">{CANCELLATION_NOTE}</p>
      </div>
      <footer className="bk2-foot bkx-foot">
        <button type="button" className="bkx-text-btn" onClick={onBack}>Back</button>
        <div className="bkx-foot-actions">
          <button type="button" className="bkx-secondary bk-press" onClick={onPayLater}>Pay later</button>
          <button type="button" className="bk2-confirm bk-press" onClick={onPay}>Pay deposit {formatCedis(deposit)}</button>
        </div>
      </footer>
    </>
  )
}
