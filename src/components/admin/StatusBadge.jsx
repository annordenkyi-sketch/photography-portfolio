const BOOKING_LABEL = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
}

const PAYMENT_LABEL = {
  paid: 'Paid',
  deposit_paid: 'Deposit',
  unpaid: 'Unpaid',
  refunded: 'Refunded',
  failed: 'Failed',
}

// What a booking has paid so far (worked out from its payments).
const STATE_LABEL = { unpaid: 'Unpaid', deposit_paid: 'Deposit paid', paid: 'Paid' }

export function BookingStatusBadge({ status }) {
  return (
    <span className={`status-badge status-badge--${status}`}>
      {BOOKING_LABEL[status] || status}
    </span>
  )
}

export function PaymentStateBadge({ state }) {
  return (
    <span className={`status-badge status-badge--${state === 'unpaid' ? 'unpaid' : state === 'paid' ? 'paid' : 'deposit_paid'}`}>
      {STATE_LABEL[state] || state}
    </span>
  )
}

export function PaymentStatusBadge({ status }) {
  return (
    <span className={`status-badge status-badge--${status}`}>
      {PAYMENT_LABEL[status] || status}
    </span>
  )
}
