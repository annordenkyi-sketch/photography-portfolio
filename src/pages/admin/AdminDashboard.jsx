import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as bookingsService from '../../services/bookingsService.js'
import * as paymentsService from '../../services/paymentsService.js'
import { useDemoData } from '../../services/demoStorage.js'
import { PaymentStatusBadge } from '../../components/admin/StatusBadge.jsx'
import DashboardWelcome from '../../components/admin/DashboardWelcome.jsx'
import StatCard from '../../components/admin/StatCard.jsx'
import DemoTourCard from '../../components/admin/DemoTourCard.jsx'
import BookingDetailModal from '../../components/admin/BookingDetailModal.jsx'
import PaymentDetailDrawer from '../../components/admin/PaymentDetailDrawer.jsx'
import useToast from '../../components/admin/useToast.jsx'
import { formatCedis, METHOD_LABEL, startOfDay, fromIsoDate } from '../../utils/adminFormat.js'
import Button from '../../components/ui/Button.jsx'

function sameYmd(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export default function AdminDashboard() {
  // Shoots and payments open in place (the booking window / payment panel).
  const [bookingId, setBookingId] = useState(null)
  const [paymentId, setPaymentId] = useState(null)
  const [toast, showToast] = useToast()
  // Re-read whenever bookings or payments change.
  const stats = useDemoData(() => {
    const bookings = bookingsService.getAll()
    const payments = paymentsService.getAll()
    const today = startOfDay(new Date())
    const weekEnd = startOfDay(new Date())
    weekEnd.setDate(weekEnd.getDate() + 7)

    const pending = bookings.filter((b) => b.status === 'pending')

    const monthIncome = payments
      .filter((p) => {
        const d = new Date(p.date)
        return (
          d.getFullYear() === today.getFullYear() &&
          d.getMonth() === today.getMonth() &&
          (p.status === 'paid' || p.status === 'deposit_paid')
        )
      })
      .reduce((sum, p) => sum + p.amount, 0)

    // Deposits received this month (online and recorded) — part of revenue.
    const monthDeposits = payments
      .filter((p) => {
        const d = new Date(p.date)
        return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && p.status === 'deposit_paid'
      })
      .reduce((sum, p) => sum + p.amount, 0)

    const isShoot = (b) => b.status === 'confirmed' || b.status === 'completed'

    const todayShoots = bookings
      .filter((b) => isShoot(b) && sameYmd(fromIsoDate(b.date), today))
      .sort((a, b) => a.time.localeCompare(b.time))

    const thisWeekShoots = bookings
      .filter((b) => {
        if (!isShoot(b)) return false
        const d = fromIsoDate(b.date)
        return d > today && d < weekEnd
      })
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

    const recentPayments = [...payments]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5)

    return {
      pendingCount: pending.length,
      monthIncome,
      monthDeposits,
      // Owed on confirmed/completed bookings (not on pending requests).
      outstanding: paymentsService.getOutstandingTotal(),
      todayShoots,
      thisWeekShoots,
      recentPayments,
      bookingById: Object.fromEntries(bookings.map((b) => [b.id, b])),
    }
  })

  return (
    <div className="admin-dashboard">
      <DashboardWelcome />

      <section className="dash-stats" aria-label="At-a-glance stats">
        <StatCard label="Pending bookings" value={stats.pendingCount} tone="warn" />
        <StatCard label="Revenue this month" value={formatCedis(stats.monthIncome)} tone="good" />
        <StatCard label="Deposits this month" value={formatCedis(stats.monthDeposits)} tone="good" note="Part of revenue" />
        <StatCard label="Outstanding balances" value={formatCedis(stats.outstanding)} tone="muted" />
      </section>

      <DemoTourCard />

      <section className="dash-actions" aria-label="Quick actions">
        <Button to="/admin/bookings?status=pending">Review pending bookings</Button>
        <Button variant="secondary" to="/admin/bookings?status=confirmed">Record a payment</Button>
        <Button variant="secondary" to="/admin/portfolio">Upload photos</Button>
      </section>

      <section className="dash-upcoming" aria-label="Upcoming shoots">
        <div className="dash-section-header">
          <h2>Upcoming shoots</h2>
        </div>
        <div className="dash-upcoming-grid">
          <ShootsColumn
            title="Today"
            emptyLabel="No shoots today."
            shoots={stats.todayShoots}
            onOpen={setBookingId}
          />
          <ShootsColumn
            title="This week"
            emptyLabel="No more shoots this week."
            shoots={stats.thisWeekShoots}
            onOpen={setBookingId}
          />
        </div>
      </section>

      <section className="dash-payments" aria-label="Recent payments">
        <div className="dash-section-header">
          <h2>Recent payments</h2>
          <Link to="/admin/payments" className="dash-link">View all →</Link>
        </div>
        {stats.recentPayments.length === 0 ? (
          <p className="dash-empty">No payments recorded yet.</p>
        ) : (
          <ul className="dash-payment-list">
            {stats.recentPayments.map((p) => {
              const booking = stats.bookingById[p.bookingId]
              return (
                <li key={p.id}>
                  <button type="button" className="dash-payment-row" onClick={() => setPaymentId(p.id)}>
                  <div className="dash-payment-main">
                    <strong>{booking?.clientName || 'Unknown client'}</strong>
                    <span className="dash-payment-meta">
                      {booking?.package || '—'} · {METHOD_LABEL[p.method] || p.method} ·{' '}
                      {new Date(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                  <div className="dash-payment-amount">
                    <strong>{formatCedis(p.amount)}</strong>
                    <PaymentStatusBadge status={p.status} />
                  </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {bookingId && (
        <BookingDetailModal id={bookingId} onClose={() => setBookingId(null)} onChanged={showToast} />
      )}
      {paymentId && (
        <PaymentDetailDrawer paymentId={paymentId} onClose={() => setPaymentId(null)} />
      )}
      {toast}
    </div>
  )
}

function ShootsColumn({ title, shoots, emptyLabel, onOpen }) {
  return (
    <div className="shoots-column">
      <h3>{title}</h3>
      {shoots.length === 0 ? (
        <p className="dash-empty">{emptyLabel}</p>
      ) : (
        <ul className="shoots-list">
          {shoots.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className="shoot-card"
                onClick={() => onOpen(b.id)}
                aria-label={`${b.clientName}, ${b.package}, ${fromIsoDate(b.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} at ${b.time}. Open booking`}
              >
              <div className="shoot-row">
                <strong>{b.clientName}</strong>
                <span className="shoot-time">
                  {fromIsoDate(b.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                  {' · '}
                  {b.time}
                </span>
              </div>
              <div className="shoot-row shoot-row--meta">
                <span>{b.package}</span>
                <span className="shoot-location">{b.location}</span>
              </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
