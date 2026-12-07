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
import { packages, formatCedis, depositFor } from '../data/packages.js'
import * as notificationsService from './notificationsService.js'
import * as mockGateway from './mockGateway.js'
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
  const id = payment.id || `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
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

// A payment that counts as money received (not refunded, not failed).
export function isActive(payment) {
  return payment.status === 'paid' || payment.status === 'deposit_paid'
}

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

// 'unpaid' | 'deposit_paid' | 'paid', worked out from the booking's
// payments (never stored), so a refund turns it back automatically.
export function getBookingPaymentState(bookingId) {
  const booking = bookingsService.getById(bookingId)
  const paid = getBookingPaid(bookingId)
  if (paid <= 0) return 'unpaid'
  if (booking && paid >= booking.totalAmount) return 'paid'
  return 'deposit_paid'
}

// Bookings that owe money: confirmed/completed ones, plus pending ones whose
// deposit is already paid (they owe the rest). Other pending requests aren't
// owed yet; cancelled/rejected ones never will be.
function owesMoney(booking) {
  if (booking.status === 'confirmed' || booking.status === 'completed') return true
  return booking.status === 'pending' && getBookingPaid(booking.id) > 0
}

// Bookings that still owe money, soonest shoot first:
// [{ booking, paid, balance }].
export function getOwedBookings() {
  return bookingsService.getAll()
    .filter(owesMoney)
    .map((booking) => ({ booking, paid: getBookingPaid(booking.id), balance: getBookingBalance(booking) }))
    .filter((x) => x.balance > 0)
    .sort((a, b) => a.booking.date.localeCompare(b.booking.date))
}

// Money still owed on confirmed and completed bookings. Pending requests
// aren't owed yet, and cancelled/rejected ones never will be.
export function getOutstandingTotal() {
  const paid = {}
  for (const x of load()) {
    if (x.status === 'paid' || x.status === 'deposit_paid') paid[x.bookingId] = (paid[x.bookingId] || 0) + x.amount
  }
  return bookingsService.getAll()
    .filter((b) => b.status === 'confirmed' || b.status === 'completed' || (b.status === 'pending' && (paid[b.id] || 0) > 0))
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

/* --- Online deposits (booking pop-up) --------------------------------- */

// Next receipt reference for the year: PS-2026-0001, PS-2026-0002… Only
// successful online deposits take a number (failed attempts don't).
export function nextReference(date = new Date()) {
  const year = date.getFullYear()
  const re = new RegExp(`^PS-${year}-(\\d{4})$`)
  const max = load().reduce((m, p) => {
    const hit = re.exec(p.reference || '')
    return hit ? Math.max(m, Number(hit[1])) : m
  }, 0)
  return `PS-${year}-${String(max + 1).padStart(4, '0')}`
}

const inFlight = new Map() // bookingId → promise, so a double click pays once

// Takes the deposit for a booking made in the public pop-up.
// `method`: { type: 'momo', network, phone } or
//           { type: 'card', number, expiry, cvv, name }.
// Resolves to { ok: true, payment } or { ok: false, payment, reason }
// ('declined' | 'timeout' | 'invalid'). Always records the attempt (Paid or
// Failed), updates notifications, and never stores card details.
//
// GOING LIVE: only mockGateway.charge() changes (see that file); this
// function and the screens stay as they are.
export function initiateDeposit(booking, method) {
  if (inFlight.has(booking.id)) return inFlight.get(booking.id)
  const run = (async () => {
    // Already paid (e.g. a retry after success): don't take money twice.
    const existing = getByBookingId(booking.id).find((p) => isActive(p) && p.type === 'deposit')
    if (existing) return { ok: true, payment: existing }

    const amount = Math.min(depositFor(booking.totalAmount), getBookingBalance(booking))
    const result = await mockGateway.charge({ amount, method })
    const base = {
      bookingId: booking.id,
      amount,
      method: method.type,
      ...(method.type === 'momo' ? { network: method.network } : {}),
      type: 'deposit',
      source: 'online',
      date: new Date().toISOString(),
    }
    if (result.ok) {
      const payment = add({ ...base, status: 'deposit_paid', reference: nextReference(), providerRef: result.providerRef })
      notificationsService.add({
        type: 'payment_received',
        message: `Deposit of ${formatCedis(amount)} received from ${booking.clientName}`,
        targetType: 'payment',
        targetId: payment.id,
      })
      return { ok: true, payment }
    }
    const payment = add({ ...base, status: 'failed', failureReason: result.reason })
    notificationsService.add({
      type: 'payment_failed',
      message: `Payment failed for ${booking.clientName}${result.reason === 'declined' ? ' (card declined)' : result.reason === 'timeout' ? ' (MoMo approval timed out)' : ''}`,
      targetType: 'payment',
      targetId: payment.id,
    })
    return { ok: false, payment, reason: result.reason }
  })()
  inFlight.set(booking.id, run)
  run.finally(() => inFlight.delete(booking.id))
  return run
}

// Refunds every active payment on a booking (used when the admin rejects or
// cancels it and ticks "Refund the deposit"). Returns the total refunded.
export function refundBookingPayments(bookingId, reason) {
  let total = 0
  for (const p of getByBookingId(bookingId)) {
    if (!isActive(p)) continue
    refund(p.id, reason)
    total += p.amount
  }
  return round2(total)
}

export function refund(id, reason) {
  return update(id, {
    status: 'refunded',
    refundReason: reason || '',
    refundedAt: new Date().toISOString(),
  })
}

// Payments the admin's Payments page has already highlighted once.
const SEEN_KEY = 'demo:paymentsSeen'
export function getSeenIds() {
  const v = readJSON(SEEN_KEY)
  return Array.isArray(v) ? v : []
}
export function markSeen(ids) {
  const seen = new Set(getSeenIds())
  let changed = false
  for (const id of ids) if (!seen.has(id)) { seen.add(id); changed = true }
  if (changed) writeJSON(SEEN_KEY, [...seen])
}

export function reset() {
  removeKey(STORAGE_KEY)
  removeKey(SEEN_KEY)
}
