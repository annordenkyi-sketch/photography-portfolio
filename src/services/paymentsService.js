// =========================================================================
// Payments service — frontend-only prototype.
// Same localStorage-overlay pattern as bookingsService, including the daily
// rebuild of the sample records (services/demoSeeds.js).
// =========================================================================
import { demoPayments as seedPayments } from '../mock/demoData.js'
import { refreshOnce, refreshFromSeed } from './pricingRefresh.js'
import { freshen, markFresh, isSeedId } from './demoSeeds.js'
import * as bookingsService from './bookingsService.js'
import { readJSON, writeJSON, removeKey } from './demoStorage.js'

const STORAGE_KEY = 'demo:payments'

// Today's sample payments whose booking exists (a sample booking can be
// left out when it clashes with one the admin added).
function seedsWithBookings() {
  const ids = new Set(bookingsService.getAll().map((b) => b.id))
  return seedPayments.filter((p) => ids.has(p.bookingId))
}

function load() {
  const saved = readJSON(STORAGE_KEY)
  if (!Array.isArray(saved)) return seedsWithBookings()
  const stored = refreshOnce(STORAGE_KEY, saved, (list) => refreshFromSeed(list, seedPayments, ['amount']))
  // Admin-made payments on a sample booking go with that booking's rebuild.
  return freshen(STORAGE_KEY, stored, seedsWithBookings, { keepUser: (x) => !isSeedId(x.bookingId), save })
}

function save(list) {
  const ok = writeJSON(STORAGE_KEY, list)
  if (ok) markFresh(STORAGE_KEY)
  return ok
}

export function getAll() {
  return load()
}

export function getByBookingId(bookingId) {
  return load().filter((p) => p.bookingId === bookingId)
}

export function add(payment) {
  const list = load()
  const id = payment.id || `pay_${Date.now().toString(36)}`
  const created = { ...payment, id, date: payment.date || new Date().toISOString() }
  const next = [created, ...list]
  save(next)
  return created
}

export function update(id, patch) {
  const list = load().map((p) => (p.id === id ? { ...p, ...patch } : p))
  save(list)
  return list.find((p) => p.id === id) || null
}

/* --- Derived helpers --------------------------------------------------- */

// Sum of all active (not refunded) payments for a booking.
export function getBookingPaid(bookingId) {
  return getByBookingId(bookingId)
    .filter((p) => p.status === 'paid' || p.status === 'deposit_paid')
    .reduce((sum, p) => sum + p.amount, 0)
}

// Money still owed on confirmed and completed bookings. Pending requests
// aren't owed yet, and cancelled/rejected ones never will be.
export function getOutstandingTotal() {
  const paid = {}
  for (const x of load()) {
    if (x.status === 'paid' || x.status === 'deposit_paid') paid[x.bookingId] = (paid[x.bookingId] || 0) + x.amount
  }
  return bookingsService.getAll()
    .filter((b) => b.status === 'confirmed' || b.status === 'completed')
    .reduce((sum, b) => sum + Math.max(0, b.totalAmount - (paid[b.id] || 0)), 0)
}

// Payment status for a booking, derived from total + what's been paid.
// Returns 'paid' | 'deposit_paid' | 'unpaid'.
export function deriveBookingPaymentStatus(bookingTotal, paid) {
  if (paid >= bookingTotal && bookingTotal > 0) return 'paid'
  if (paid > 0) return 'deposit_paid'
  return 'unpaid'
}

export function refund(id, reason) {
  return update(id, {
    status: 'refunded',
    refundReason: reason || '',
    refundedAt: new Date().toISOString(),
  })
}

export function reset() {
  removeKey(STORAGE_KEY)
}
