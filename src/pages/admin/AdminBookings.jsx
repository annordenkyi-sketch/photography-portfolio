import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as bookingsService from '../../services/bookingsService.js'
import { useDemoData } from '../../services/demoStorage.js'
import { BookingStatusBadge, PaymentStateBadge } from '../../components/admin/StatusBadge.jsx'
import * as paymentsService from '../../services/paymentsService.js'
import BookingDetailModal from '../../components/admin/BookingDetailModal.jsx'
import AddBookingModal from '../../components/admin/AddBookingModal.jsx'
import useToast from '../../components/admin/useToast.jsx'
import { fromIsoDate } from '../../utils/adminFormat.js'

const DEFAULT_FILTER = {
  status: 'all',
  dateFrom: '',
  dateTo: '',
  search: '',
}
const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'rejected']

const PAGE_SIZE = 10

function formatDate(iso) {
  return fromIsoDate(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// Filters can arrive in the address: ?q=… (top search bar), ?status=pending
// (Dashboard "Review pending bookings"), ?open=bk_… (a notification).
function filterFromParams(params) {
  const status = params.get('status')
  return {
    ...DEFAULT_FILTER,
    search: params.get('q') || '',
    status: STATUSES.includes(status) ? status : 'all',
  }
}

export default function AdminBookings() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [filter, setFilter] = useState(() => filterFromParams(searchParams))
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState(() => searchParams.get('open'))
  // Which tab the booking window opens on (links from the Payments page ask for Payments).
  const [openTab, setOpenTab] = useState(() => searchParams.get('tab'))
  const openBooking = (bid) => { setOpenTab(null); setSelectedId(bid) }
  const [showAdd, setShowAdd] = useState(false)
  const [toast, showToast] = useToast()

  // A new top-bar search (or link) while already on this page.
  const paramKey = searchParams.toString()
  useEffect(() => {
    if (!paramKey) return
    const params = new URLSearchParams(paramKey)
    if (params.has('q') || params.has('status')) setFilter(filterFromParams(params))
    if (params.get('open')) { setSelectedId(params.get('open')); setOpenTab(params.get('tab')) }
    // Keep the address clean once the filter is applied.
    setSearchParams({}, { replace: true })
  }, [paramKey, setSearchParams])

  // Re-reads whenever bookings change (here, in a modal, or another tab).
  const bookings = useDemoData(() => bookingsService.getAll())

  const filtered = useMemo(() => {
    const q = filter.search.trim().toLowerCase()
    const digits = q.replace(/\D/g, '')
    return bookings
      .filter((b) => {
        if (filter.status !== 'all' && b.status !== filter.status) return false
        if (filter.dateFrom && b.date < filter.dateFrom) return false
        if (filter.dateTo && b.date > filter.dateTo) return false
        if (q) {
          const nameHit = b.clientName.toLowerCase().includes(q)
          const phoneHit = digits.length >= 3 && b.phone.replace(/\D/g, '').includes(digits)
          if (!nameHit && !phoneHit) return false
        }
        return true
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [bookings, filter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages) // shrinks with the results
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  function handleChange(e) {
    const { name, value } = e.target
    setFilter((f) => ({ ...f, [name]: value }))
    setPage(1)
  }

  function resetFilters() {
    setFilter(DEFAULT_FILTER)
    setPage(1)
  }

  return (
    <div className="admin-bookings-page">
      <header className="admin-page-heading">
        <div>
          <h1>Bookings</h1>
          <p>
            {filtered.length === 0
              ? 'No bookings match'
              : `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} of ${filtered.length}`}
            {filtered.length !== bookings.length ? ` (${bookings.length} total)` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}>
          + Add booking
        </button>
      </header>

      <section className="admin-filters" aria-label="Filter bookings">
        <div className="admin-filter-field">
          <label htmlFor="filter-search">Search</label>
          <input
            type="search"
            id="filter-search"
            name="search"
            value={filter.search}
            onChange={handleChange}
            placeholder="Client name or phone…"
          />
        </div>
        <div className="admin-filter-field">
          <label htmlFor="filter-status">Status</label>
          <select id="filter-status" name="status" value={filter.status} onChange={handleChange}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div className="admin-filter-field">
          <label htmlFor="filter-from">From</label>
          <input
            type="date"
            id="filter-from"
            name="dateFrom"
            value={filter.dateFrom}
            onChange={handleChange}
          />
        </div>
        <div className="admin-filter-field">
          <label htmlFor="filter-to">To</label>
          <input
            type="date"
            id="filter-to"
            name="dateTo"
            value={filter.dateTo}
            onChange={handleChange}
          />
        </div>
        <button type="button" className="admin-filter-reset" onClick={resetFilters}>
          Clear
        </button>
      </section>

      {filtered.length === 0 ? (
        <p className="admin-empty">No bookings match your filters.</p>
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Package</th>
                  <th>Date & time</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((b) => (
                  <tr key={b.id} onClick={() => openBooking(b.id)} tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openBooking(b.id)
                      }
                    }}
                  >
                    <td>
                      <div className="admin-cell-primary">{b.clientName}</div>
                      <div className="admin-cell-sub">{b.phone}</div>
                    </td>
                    <td>{b.package}</td>
                    <td>
                      <div>{formatDate(b.date)}</div>
                      <div className="admin-cell-sub">{b.time}</div>
                    </td>
                    <td>{b.location}</td>
                    <td>
                      <div className="bk-badges">
                        <BookingStatusBadge status={b.status} />
                        {(b.status === 'pending' || b.status === 'confirmed' || b.status === 'completed') && (
                          <PaymentStateBadge state={paymentsService.getBookingPaymentState(b.id)} />
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="admin-row-chevron" aria-hidden="true">›</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="admin-cards">
            {pageItems.map((b) => (
              <li key={b.id}>
                <button type="button" className="admin-card" onClick={() => openBooking(b.id)}>
                  <div className="admin-card-top">
                    <strong>{b.clientName}</strong>
                    <span className="bk-badges">
                      <BookingStatusBadge status={b.status} />
                      {(b.status === 'pending' || b.status === 'confirmed' || b.status === 'completed') && (
                        <PaymentStateBadge state={paymentsService.getBookingPaymentState(b.id)} />
                      )}
                    </span>
                  </div>
                  <div className="admin-card-row">
                    {b.package} · {formatDate(b.date)} · {b.time}
                  </div>
                  <div className="admin-card-row admin-cell-sub">{b.location}</div>
                  <div className="admin-card-row admin-cell-sub">{b.phone}</div>
                </button>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <nav className="admin-pagination" aria-label="Bookings pagination">
              <button
                type="button"
                className="admin-pagination-btn"
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1}
              >
                ← Previous
              </button>
              <span className="admin-pagination-info">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="admin-pagination-btn"
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage === totalPages}
              >
                Next →
              </button>
            </nav>
          )}
        </>
      )}

      {selectedId && (
        <BookingDetailModal
          id={selectedId}
          initialTab={openTab === 'payments' ? 'payments' : 'details'}
          onClose={() => setSelectedId(null)}
          onChanged={showToast}
        />
      )}

      {showAdd && (
        <AddBookingModal
          onClose={() => setShowAdd(false)}
          onCreated={showToast}
        />
      )}

      {toast}
    </div>
  )
}
