import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as bookingsService from '../../services/bookingsService.js'
import * as paymentsService from '../../services/paymentsService.js'
import { useDemoData } from '../../services/demoStorage.js'
import { PaymentStatusBadge } from '../../components/admin/StatusBadge.jsx'
import PaymentDetailDrawer from '../../components/admin/PaymentDetailDrawer.jsx'
import BookingDetailModal from '../../components/admin/BookingDetailModal.jsx'
import useToast from '../../components/admin/useToast.jsx'
import { toIsoDate } from '../../components/admin/MonthCalendar.jsx'
import { formatCedis, METHOD_LABEL, startOfDay, fromIsoDate } from '../../utils/adminFormat.js'

const DEFAULT_FILTER = { status: 'all', method: 'all', range: 'all', dateFrom: '', dateTo: '', search: '' }
const MONTH_FORMATTER = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })

// Payment timestamps are full ISO times; shoot dates are 'YYYY-MM-DD'.
function formatDate(iso) {
  const d = iso.length === 10 ? fromIsoDate(iso) : new Date(iso)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

/* Compute from/to iso-dates for the preset range options */
function resolveRange(range) {
  const today = startOfDay(new Date())
  const toIso = toIsoDate // local dates (toISOString would shift them to UTC)
  if (range === 'week') {
    const from = new Date(today); from.setDate(from.getDate() - 7)
    return { from: toIso(from), to: toIso(today) }
  }
  if (range === 'month') {
    const from = new Date(today.getFullYear(), today.getMonth(), 1)
    const to = new Date(today.getFullYear(), today.getMonth() + 1, 0)
    return { from: toIso(from), to: toIso(to) }
  }
  if (range === 'last_month') {
    const from = new Date(today.getFullYear(), today.getMonth() - 1, 1)
    const to = new Date(today.getFullYear(), today.getMonth(), 0)
    return { from: toIso(from), to: toIso(to) }
  }
  return null
}

function toCsv(rows) {
  const header = [
    'Reference', 'Client', 'Phone', 'Package', 'Shoot date',
    'Amount (GH₵)', 'Method', 'Payment date', 'Status',
  ]
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [header.join(',')]
  for (const r of rows) {
    lines.push([
      r.reference || r.id, r.clientName, r.phone, r.package, r.shootDate,
      r.amount, METHOD_LABEL[r.method] || r.method,
      r.paymentDate, r.statusLabel,
    ].map(esc).join(','))
  }
  return lines.join('\n')
}

function download(text, filename, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  URL.revokeObjectURL(url)
}

const STATUS_LABEL = { paid: 'Paid', deposit_paid: 'Deposit paid', refunded: 'Refunded', failed: 'Failed' }

const NETWORK_LABEL = { mtn: 'MTN', telecel: 'Telecel', airteltigo: 'AirtelTigo' }
// "MoMo · MTN" for online MoMo payments, otherwise the method name.
function methodText(p) {
  const label = METHOD_LABEL[p.method] || p.method
  return p.method === 'momo' && NETWORK_LABEL[p.network] ? `${label} · ${NETWORK_LABEL[p.network]}` : label
}

export default function AdminPayments() {
  const [searchParams] = useSearchParams()
  const [filter, setFilter] = useState(() => ({ ...DEFAULT_FILTER, search: searchParams.get('q') || '' }))
  // ?open=pay_xxx (e.g. from a notification) opens that payment.
  const [selectedId, setSelectedId] = useState(() => searchParams.get('open'))
  // Payments made online that this browser's admin hasn't seen yet get a
  // short highlight, once (worked out on arrival, then remembered).
  const [newIds] = useState(() => {
    const seen = new Set(paymentsService.getSeenIds())
    return new Set(paymentsService.getAll().filter((p) => p.source === 'online' && !seen.has(p.id)).map((p) => p.id))
  })
  useEffect(() => {
    if (newIds.size) paymentsService.markSeen([...newIds])
  }, [newIds])
  // "Still owed" → Record payment opens that booking on the payment form.
  const [payBookingId, setPayBookingId] = useState(null)
  // Pending (deposit paid online, not confirmed yet) → open the booking itself.
  const [openBookingId, setOpenBookingId] = useState(null)
  const [showAllOwed, setShowAllOwed] = useState(false)
  const [toast, showToast] = useToast()

  // Re-read whenever bookings or payments change.
  const { bookings, payments, outstanding, owed } = useDemoData(() => ({
    bookings: bookingsService.getAll(),
    payments: paymentsService.getAll(),
    outstanding: paymentsService.getOutstandingTotal(),
    owed: paymentsService.getOwedBookings(),
  }))
  const bookingById = useMemo(() => Object.fromEntries(bookings.map((b) => [b.id, b])), [bookings])

  const effectiveRange = useMemo(() => {
    const preset = resolveRange(filter.range)
    if (preset) return preset
    return { from: filter.dateFrom, to: filter.dateTo }
  }, [filter.range, filter.dateFrom, filter.dateTo])

  // --- Summary stats ---------------------------------------------------
  const stats = useMemo(() => {
    const now = new Date()
    const monthY = now.getFullYear(); const monthM = now.getMonth()

    const incomeThisMonth = payments
      .filter(paymentsService.isActive)
      .filter((p) => {
        const d = new Date(p.date)
        return d.getFullYear() === monthY && d.getMonth() === monthM
      })
      .reduce((s, p) => s + p.amount, 0)

    const paymentsThisMonthCount = payments
      .filter((p) => {
        const d = new Date(p.date)
        return d.getFullYear() === monthY && d.getMonth() === monthM
      }).length

    const totalAllTime = payments
      .filter(paymentsService.isActive)
      .reduce((s, p) => s + p.amount, 0)

    return { incomeThisMonth, totalAllTime, paymentsThisMonthCount, outstanding }
  }, [payments, outstanding])

  // --- Filtered + enriched list ----------------------------------------
  const filtered = useMemo(() => {
    const q = filter.search.trim().toLowerCase()
    return payments
      .map((p) => {
        const b = bookingById[p.bookingId]
        return {
          ...p,
          clientName: b?.clientName || 'Unknown client',
          phone: b?.phone || '',
          package: b?.package || '',
          shootDate: b?.date || '',
          paymentDate: p.date,
          statusLabel: STATUS_LABEL[p.status] || p.status,
        }
      })
      .filter((p) => {
        if (filter.status !== 'all' && p.status !== filter.status) return false
        if (filter.method !== 'all' && p.method !== filter.method) return false
        const day = toIsoDate(new Date(p.date)) // the payment's local date
        if (effectiveRange.from && day < effectiveRange.from) return false
        if (effectiveRange.to && day > effectiveRange.to) return false
        if (q) {
          const haystack = `${p.clientName} ${p.phone} ${p.id} ${p.reference || ''}`.toLowerCase()
          if (!haystack.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [payments, bookingById, filter, effectiveRange])

  // --- Group by month (desc) ------------------------------------------
  const grouped = useMemo(() => {
    const map = new Map()
    for (const p of filtered) {
      const d = new Date(p.date)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      if (!map.has(key)) {
        map.set(key, { key, label: MONTH_FORMATTER.format(d), items: [], subtotal: 0 })
      }
      const bucket = map.get(key)
      bucket.items.push(p)
      if (paymentsService.isActive(p)) bucket.subtotal += p.amount
    }
    return [...map.values()] // already desc because filtered is desc
  }, [filtered])

  function handleFilter(e) {
    const { name, value } = e.target
    setFilter((f) => ({ ...f, [name]: value, ...(name === 'range' && value !== 'custom' ? { dateFrom: '', dateTo: '' } : {}) }))
  }

  function reset() { setFilter(DEFAULT_FILTER) }

  function handleExport() {
    const stamp = new Date().toISOString().slice(0, 10)
    download(toCsv(filtered), `perry-studios-payments-${stamp}.csv`)
  }

  const OWED_PREVIEW = 5
  const owedShown = showAllOwed ? owed : owed.slice(0, OWED_PREVIEW)
  const paymentsWord = (n) => `${n} payment${n === 1 ? '' : 's'}`

  return (
    <div className="admin-payments-page admin-payments-history">
      <header className="admin-page-heading">
        <div>
          <h1>Payments</h1>
          <p>
            {filtered.length === 0 ? 'No payments match' : `${paymentsWord(filtered.length)} shown`}
            {filtered.length !== payments.length ? ` of ${payments.length}` : ''}
          </p>
        </div>
        <div className="admin-page-heading-actions">
          <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={filtered.length === 0}>
            Export CSV
          </button>
        </div>
      </header>

      <section className="pay-summary" aria-label="Payment summary">
        <div className="pay-figure">
          <p className="pay-figure-label">Received this month</p>
          <p className="pay-figure-value">{formatCedis(stats.incomeThisMonth)}</p>
          <p className="pay-figure-note">{paymentsWord(stats.paymentsThisMonthCount)}</p>
        </div>
        <div className="pay-figure">
          <p className="pay-figure-label">Received all time</p>
          <p className="pay-figure-value">{formatCedis(stats.totalAllTime)}</p>
          <p className="pay-figure-note">{paymentsWord(payments.filter(paymentsService.isActive).length)}</p>
        </div>
        <div className="pay-figure">
          <p className="pay-figure-label">Still owed</p>
          <p className={`pay-figure-value${stats.outstanding > 0 ? ' is-owed' : ''}`}>{formatCedis(stats.outstanding)}</p>
          <p className="pay-figure-note">{owed.length === 0 ? 'Nothing outstanding' : `on ${owed.length} booking${owed.length === 1 ? '' : 's'}`}</p>
        </div>
      </section>

      {owed.length > 0 && (
        <section className="pay-owed" aria-labelledby="pay-owed-title">
          <div className="pay-section-head">
            <h2 id="pay-owed-title">Still owed</h2>
            <p>Soonest shoot first</p>
          </div>
          <ul className="pay-owed-list">
            {owedShown.map(({ booking, paid, balance }) => (
              <li key={booking.id} className="pay-owed-row">
                <div className="pay-owed-main">
                  <p className="pay-owed-client">
                    {booking.clientName}
                    {booking.status === 'pending' && <span className="pay-owed-tag">Awaiting confirmation</span>}
                  </p>
                  <p className="pay-owed-meta">
                    {booking.package} · shoot {formatDate(booking.date)} · paid {formatCedis(paid)} of {formatCedis(booking.totalAmount)}
                  </p>
                </div>
                <p className="pay-owed-amount">{formatCedis(balance)}</p>
                {booking.status === 'pending' ? (
                  <button type="button" className="btn btn-secondary pay-owed-btn" onClick={() => setOpenBookingId(booking.id)}>
                    Open booking
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary pay-owed-btn" onClick={() => setPayBookingId(booking.id)}>
                    Record payment
                  </button>
                )}
              </li>
            ))}
          </ul>
          {owed.length > OWED_PREVIEW && (
            <button type="button" className="pay-owed-more" onClick={() => setShowAllOwed((v) => !v)}>
              {showAllOwed ? 'Show fewer' : `Show all ${owed.length}`}
            </button>
          )}
        </section>
      )}

      <section className="admin-filters" aria-label="Filter payment history">
        <div className="admin-filter-field">
          <label htmlFor="hist-search">Search</label>
          <input
            type="search"
            id="hist-search"
            name="search"
            value={filter.search}
            onChange={handleFilter}
            placeholder="Client, phone, or reference…"
          />
        </div>
        <div className="admin-filter-field">
          <label htmlFor="hist-range">Date range</label>
          <select id="hist-range" name="range" value={filter.range} onChange={handleFilter}>
            <option value="all">All time</option>
            <option value="week">This week</option>
            <option value="month">This month</option>
            <option value="last_month">Last month</option>
            <option value="custom">Custom…</option>
          </select>
        </div>
        {filter.range === 'custom' && (
          <>
            <div className="admin-filter-field">
              <label htmlFor="hist-from">From</label>
              <input type="date" id="hist-from" name="dateFrom" value={filter.dateFrom} onChange={handleFilter} />
            </div>
            <div className="admin-filter-field">
              <label htmlFor="hist-to">To</label>
              <input type="date" id="hist-to" name="dateTo" value={filter.dateTo} onChange={handleFilter} />
            </div>
          </>
        )}
        <div className="admin-filter-field">
          <label htmlFor="hist-method">Method</label>
          <select id="hist-method" name="method" value={filter.method} onChange={handleFilter}>
            <option value="all">All methods</option>
            <option value="momo">MoMo</option>
            <option value="card">Card</option>
            <option value="cash">Cash</option>
            <option value="bank">Bank transfer</option>
          </select>
        </div>
        <div className="admin-filter-field">
          <label htmlFor="hist-status">Status</label>
          <select id="hist-status" name="status" value={filter.status} onChange={handleFilter}>
            <option value="all">All statuses</option>
            <option value="paid">Paid</option>
            <option value="deposit_paid">Deposit paid</option>
            <option value="refunded">Refunded</option>
            <option value="failed">Failed</option>
          </select>
        </div>
        <button type="button" className="admin-filter-reset" onClick={reset}>Clear</button>
      </section>

      {grouped.length === 0 ? (
        <p className="admin-empty">No payments match your filters.</p>
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table pay-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Client</th>
                  <th scope="col">Method</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="pay-col-amount">Amount</th>
                </tr>
              </thead>
              {grouped.map((group) => (
                <tbody key={group.key}>
                    <tr className="pay-month-row">
                      <th scope="rowgroup" colSpan={5}>
                        <span className="pay-month-name">{group.label}</span>
                        <span className="pay-month-meta"> · {paymentsWord(group.items.length)} · {formatCedis(group.subtotal)}</span>
                      </th>
                    </tr>
                    {group.items.map((p) => (
                      <tr
                        key={p.id}
                        className={`pay-row${newIds.has(p.id) ? ' is-new' : ''}`}
                        onClick={() => setSelectedId(p.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(p.id) }
                        }}
                      >
                        <td className="pay-col-date">{formatDate(p.date)}</td>
                        <td>
                          <div className="admin-cell-primary">{p.clientName}</div>
                          <div className="admin-cell-sub">{p.package || '—'}</div>
                        </td>
                        <td>{methodText(p)}</td>
                        <td><PaymentStatusBadge status={p.status} /></td>
                        <td className={`pay-col-amount${p.status === 'refunded' ? ' is-refunded' : ''}${p.status === 'failed' ? ' is-failed' : ''}`}>{formatCedis(p.amount)}</td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </div>

          <div className="pay-cards admin-cards">
            {grouped.map((group) => (
              <section key={group.key} className="pay-card-group" aria-label={group.label}>
                <p className="pay-month-head">
                  <span className="pay-month-name">{group.label}</span>
                  <span className="pay-month-meta"> · {formatCedis(group.subtotal)}</span>
                </p>
                <ul className="admin-cards">
                  {group.items.map((p) => (
                    <li key={p.id}>
                      <button type="button" className={`admin-card${newIds.has(p.id) ? ' is-new' : ''}`} onClick={() => setSelectedId(p.id)}>
                        <div className="admin-card-top">
                          <strong>{p.clientName}</strong>
                          <strong className="pay-card-amount">{formatCedis(p.amount)}</strong>
                        </div>
                        <div className="admin-card-row admin-cell-sub pay-card-row">
                          <span>{formatDate(p.date)} · {methodText(p)}</span>
                          <PaymentStatusBadge status={p.status} />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      {selectedId && (
        <PaymentDetailDrawer
          paymentId={selectedId}
          onClose={() => setSelectedId(null)}
        />
      )}

      {openBookingId && (
        <BookingDetailModal
          id={openBookingId}
          initialTab="payments"
          onClose={() => setOpenBookingId(null)}
          onChanged={showToast}
        />
      )}

      {payBookingId && (
        <BookingDetailModal
          id={payBookingId}
          initialAction="payment"
          onClose={() => setPayBookingId(null)}
          onChanged={showToast}
        />
      )}

      {toast}
    </div>
  )
}
