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
import { packages, formatCedis } from '../data/packages.js'
import { METHOD_LABEL } from '../utils/adminFormat.js'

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

// Sum of all active (not refunded) payments for a booking. Rounded to the
// pesewa: amounts with cents add up with tiny float errors otherwise.
export function getBookingPaid(bookingId) {
  return round2(getByBookingId(bookingId)
    .filter((p) => p.status === 'paid' || p.status === 'deposit_paid')
    .reduce((sum, p) => sum + p.amount, 0))
}

// What's still owed on a booking (never below zero).
export function getBookingBalance(booking) {
  return booking ? Math.max(0, round2(booking.totalAmount - getBookingPaid(booking.id))) : 0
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
    .reduce((sum, b) => round2(sum + Math.max(0, round2(b.totalAmount - (paid[b.id] || 0)))), 0)
}

// Payment status for a booking, derived from total + what's been paid.
// Returns 'paid' | 'deposit_paid' | 'unpaid'.
export function deriveBookingPaymentStatus(bookingTotal, paid) {
  if (paid >= bookingTotal && bookingTotal > 0) return 'paid'
  if (paid > 0) return 'deposit_paid'
  return 'unpaid'
}

/* --- Recording a payment (admin) --------------------------------------- */

// What's left to pay on a booking, its package deposit, and the amount the
// "Record payment" form suggests: the deposit while nothing is paid yet,
// otherwise the whole balance.
export function suggestPayment(booking) {
  if (!booking) return { balance: 0, deposit: 0, suggested: 0 }
  const paid = getBookingPaid(booking.id)
  const balance = getBookingBalance(booking)
  const pkg = packages.find((p) => p.name === booking.package)
  const deposit = pkg ? Math.min(balance, Math.round((pkg.amount * (pkg.depositPercent || 0)) / 100)) : 0
  const suggested = paid === 0 && deposit > 0 ? deposit : balance
  return { balance, deposit, suggested }
}

// Saves a payment the studio received. `day` is 'YYYY-MM-DD' (local). Throws
// an Error whose message can be shown to the admin as-is.
export function recordPayment({ bookingId, amount, method, day }) {
  const booking = bookingsService.getById(bookingId)
  if (!booking || (booking.status !== 'confirmed' && booking.status !== 'completed')) {
    throw new Error('This booking can’t take payments.')
  }
  if (!METHOD_LABEL[method]) throw new Error('Pick a payment method.')
  const value = amount === '' || amount == null ? NaN : round2(Number(amount))
  if (!Number.isFinite(value) || value <= 0) throw new Error('Enter an amount above zero.')
  const { balance } = suggestPayment(booking)
  if (value > balance) throw new Error(`That is more than the balance of ${formatCedis(balance)}.`)
  const when = new Date(`${day}T00:00:00`)
  if (Number.isNaN(when.getTime())) throw new Error('Pick the date it was paid.')
  const now = new Date()
  when.setHours(now.getHours(), now.getMinutes(), now.getSeconds())
  if (when.getTime() > now.getTime()) throw new Error('The payment date can’t be in the future.')
  return add({
    bookingId,
    amount: value,
    method,
    date: when.toISOString(),
    status: value >= balance ? 'paid' : 'deposit_paid',
  })
}

function round2(n) {
  return Math.round(n * 100) / 100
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
