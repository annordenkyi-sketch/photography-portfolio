// =========================================================================
// Slots service — frontend-only prototype.
//
// Combines the admin's slot settings, the day/slot block list, and the
// bookings data to compute whether a given date (or specific slot on a
// date) is available, pending, booked, or blocked.
//
// Slot statuses are DERIVED, not stored — booking status transitions
// automatically propagate to the calendar.
// =========================================================================
import defaultSettings from '../mock/slotSettings.js'
import { refreshOnce, refreshSlotSettings, fallbackSlotCount } from './pricingRefresh.js'
import defaultBlocks from '../mock/blockedDates.js'
import * as bookingsService from './bookingsService.js'
import * as paymentsService from './paymentsService.js'
import { readJSON, writeJSON, removeKey } from './demoStorage.js'

const SETTINGS_KEY = 'demo:slotSettings'
const BLOCKS_KEY = 'demo:blockedDates'

/* --- Settings persistence --------------------------------------------- */
function loadSettings() {
  const saved = readJSON(SETTINGS_KEY)
  if (!saved || typeof saved !== 'object') return defaultSettings
  return refreshOnce(SETTINGS_KEY, saved, (s) => refreshSlotSettings(s, defaultSettings))
}

function saveSettings(settings) {
  return writeJSON(SETTINGS_KEY, settings)
}

/* --- Block list persistence ------------------------------------------- */
// Never edited in place: every change builds a new list and saves it.
function loadBlocks() {
  const saved = readJSON(BLOCKS_KEY)
  return Array.isArray(saved) ? saved : defaultBlocks
}

function saveBlocks(blocks) {
  return writeJSON(BLOCKS_KEY, blocks)
}

/* --- Public read API --------------------------------------------------- */
export function getSettings() {
  return loadSettings()
}

export function updateSettings(patch) {
  const next = { ...loadSettings(), ...patch }
  saveSettings(next)
  return next
}

export function getBlocks() {
  return loadBlocks()
}

export function isDayBlocked(date) {
  const b = loadBlocks().find((x) => x.date === date)
  return !!b && b.slotIds === null
}

export function getBlockedSlotIds(date) {
  const b = loadBlocks().find((x) => x.date === date)
  if (!b) return []
  if (b.slotIds === null) return 'all'
  return b.slotIds
}

export function isWorkingDay(date) {
  const settings = loadSettings()
  const day = new Date(date + 'T00:00:00').getDay()
  return settings.workingDays.includes(day)
}

// "YYYY-MM-DD" in local time (never toISOString, which shifts to UTC).
export function localIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Is this date before today (local time)?
export function isPastDate(date, now = new Date()) {
  return date < localIso(now)
}

const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

// Has this slot already started (past date, or today and its start time gone)?
function hasStarted(date, slot, now) {
  const today = localIso(now)
  if (date !== today) return date < today
  return now.getHours() * 60 + now.getMinutes() >= minutesOf(slot.start)
}

// The slots a booking holds. Older saved bookings may only have a start
// time ("13:00") and no slotIds — work them out so they still hold their
// slots (read-time migration; nothing is rewritten).
function bookingSlotIds(b, settings) {
  if (Array.isArray(b.slotIds)) return b.slotIds
  const start = String(b.time || '').slice(0, 5)
  const i = settings.slots.findIndex((s) => s.start === start)
  if (i < 0) return []
  const n = settings.packageSlots?.[b.package] || fallbackSlotCount(b.package) || 1
  return settings.slots.slice(i, i + n).map((s) => s.id)
}

export function getPackageSlotCount(packageName) {
  const settings = loadSettings()
  return settings.packageSlots?.[packageName] || fallbackSlotCount(packageName)
}

// Public booking rules, with defaults for settings saved before they existed.
export function getBookingRules() {
  const s = loadSettings()
  return {
    minNoticeHours: Number.isFinite(s.minNoticeHours) ? s.minNoticeHours : defaultSettings.minNoticeHours,
    bookingWindowDays: Number.isFinite(s.bookingWindowDays) ? s.bookingWindowDays : defaultSettings.bookingWindowDays,
  }
}

// Last date visitors can book ("YYYY-MM-DD").
export function getLastBookableDate(now = new Date()) {
  const d = new Date(now); d.setDate(d.getDate() + getBookingRules().bookingWindowDays)
  return localIso(d)
}

/* --- Mutations: blocking ---------------------------------------------- */
export function blockDay(date, reason = '') {
  saveBlocks([...loadBlocks().filter((b) => b.date !== date), { date, slotIds: null, reason }])
}

export function unblockDay(date) {
  saveBlocks(loadBlocks().filter((b) => b.date !== date))
}

export function blockSlot(date, slotId) {
  const blocks = loadBlocks()
  const existing = blocks.find((b) => b.date === date)
  if (existing && existing.slotIds === null) return // whole day already blocked
  if (existing?.slotIds.includes(slotId)) return
  saveBlocks(existing
    ? blocks.map((b) => (b.date === date ? { ...b, slotIds: [...b.slotIds, slotId] } : b))
    : [...blocks, { date, slotIds: [slotId] }])
}

export function unblockSlot(date, slotId) {
  const blocks = loadBlocks()
  const existing = blocks.find((b) => b.date === date)
  if (!existing || existing.slotIds === null) return
  const slotIds = existing.slotIds.filter((s) => s !== slotId)
  saveBlocks(slotIds.length === 0
    ? blocks.filter((b) => b.date !== date)
    : blocks.map((b) => (b.date === date ? { ...b, slotIds } : b)))
}

/* --- Derived state ---------------------------------------------------- */

// A booking that firmly holds its slot: confirmed/completed, or pending with
// a paid deposit (the visitor paid online; the owner still confirms).
function holdsFirmly(b) {
  return b.status === 'confirmed' || b.status === 'completed'
    || (b.status === 'pending' && paymentsService.getBookingPaid(b.id) > 0)
}

/**
 * Returns array of { slot, status, bookings[] } for every slot in settings
 * on the given date. Status is one of: available | pending | booked | blocked.
 * `ignoreBookingId` leaves one booking out (e.g. while rescheduling it, its
 * own slots count as free).
 */
export function getDaySlotStatuses(date, { ignoreBookingId = null } = {}) {
  const settings = loadSettings()
  const bookings = bookingsService.getAll()
  const dayBlocked = isDayBlocked(date)
  const blockedSlotIds = dayBlocked ? [] : getBlockedSlotIds(date) || []

  return settings.slots.map((slot) => {
    if (dayBlocked || (Array.isArray(blockedSlotIds) && blockedSlotIds.includes(slot.id))) {
      return { slot, status: 'blocked', bookings: [] }
    }
    const slotBookings = bookings.filter(
      (b) => b.id !== ignoreBookingId && b.date === date && bookingSlotIds(b, settings).includes(slot.id),
    )
    const confirmed = slotBookings.find(holdsFirmly)
    const pending = slotBookings.find((b) => b.status === 'pending')
    if (confirmed) return { slot, status: 'booked', bookings: [confirmed] }
    if (pending) return { slot, status: 'pending', bookings: [pending] }
    return { slot, status: 'available', bookings: [] }
  })
}

/**
 * Short summary used by the month calendar: counts and whether the day is
 * fully blocked / fully booked / partially available.
 */
export function getDayAvailability(date, options) {
  if (!isWorkingDay(date)) return { kind: 'offday', total: 0, available: 0 }
  const statuses = getDaySlotStatuses(date, options)
  const total = statuses.length
  const blockedCount = statuses.filter((s) => s.status === 'blocked').length
  const available = statuses.filter((s) => s.status === 'available').length
  if (blockedCount === total && total > 0) return { kind: 'blocked', total, available: 0 }
  if (available === 0) return { kind: 'full', total, available: 0 }
  if (available === total) return { kind: 'open', total, available }
  return { kind: 'partial', total, available }
}

// Worst state wins when a booking needs several slots in a row.
// 'soon' = starts within the minimum notice (public bookings only).
const RUN_ORDER = ['passed', 'blocked', 'booked', 'pending', 'soon', 'available']

// Does this slot start within `hours` from now?
function tooSoon(date, slot, now, hours) {
  if (!hours) return false
  const start = new Date(`${date}T${slot.start}:00`)
  return start.getTime() - now.getTime() < hours * 3600 * 1000
}

/**
 * THE shared list of bookable times for a date: every possible start for a
 * package needing `slotsNeeded` slots in a row, each with its state —
 * available | pending | booked | blocked | passed (already started today).
 * Nothing is left out, so the public pop-up can show every time and grey
 * out the ones that can't be picked. Built on getDaySlotStatuses (what the
 * admin Calendar shows), so both always agree. Off days return [].
 * options: { ignoreBookingId, now, minNoticeHours } — pass minNoticeHours for
 * public bookings; times starting sooner get the state 'soon'.
 */
export function getDaySlots(date, slotsNeeded = 1, { ignoreBookingId = null, now = new Date(), minNoticeHours = 0 } = {}) {
  if (!isWorkingDay(date)) return []
  const statuses = getDaySlotStatuses(date, { ignoreBookingId })
  const runs = []
  for (let i = 0; i <= statuses.length - slotsNeeded; i++) {
    const chunk = statuses.slice(i, i + slotsNeeded)
    const states = chunk.map((s) => s.status)
    if (hasStarted(date, chunk[0].slot, now)) states.push('passed')
    else if (tooSoon(date, chunk[0].slot, now, minNoticeHours)) states.push('soon')
    const status = RUN_ORDER.find((s) => states.includes(s))
    runs.push({
      startSlot: chunk[0].slot,
      slotIds: chunk.map((s) => s.slot.id),
      label: slotsNeeded === 1
        ? chunk[0].slot.label
        : `${chunk[0].slot.start} – ${chunk[chunk.length - 1].slot.end}`,
      status,
    })
  }
  return runs
}

/**
 * Only the times that can be booked right now (see getDaySlots). Used by
 * the public booking picker and the admin add/reschedule pickers. Past
 * dates and times that have already started have none.
 */
export function getAvailableRuns(date, slotsNeeded = 1, options = {}) {
  if (isPastDate(date, options.now) || isDayBlocked(date)) return []
  return getDaySlots(date, slotsNeeded, options)
    .filter((r) => r.status === 'available')
    .map(({ startSlot, slotIds, label }) => ({ startSlot, slotIds, label }))
}

export function isDateBookable(date, slotsNeeded = 1, options) {
  return getAvailableRuns(date, slotsNeeded, options).length > 0
}

/** First date after `fromDate` (and not before today) with a free time, or null. */
export function getNextAvailableDate(fromDate, slotsNeeded = 1, options = {}, maxDays = getBookingRules().bookingWindowDays) {
  const today = localIso(options.now)
  const start = new Date(`${fromDate > today ? fromDate : today}T00:00:00`)
  for (let i = fromDate >= today ? 1 : 0; i <= maxDays; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i)
    const iso = localIso(d)
    if (iso > getLastBookableDate(options.now)) return null
    if (isDateBookable(iso, slotsNeeded, options)) return iso
  }
  return null
}

/**
 * Other active bookings already holding any of this booking's slots
 * (used before accepting a request).
 */
export function findClashes(booking) {
  const settings = loadSettings()
  const mine = bookingSlotIds(booking, settings)
  return bookingsService.getAll().filter((b) => (
    b.id !== booking.id
    && holdsFirmly(b)
    && b.date === booking.date
    && bookingSlotIds(b, settings).some((s) => mine.includes(s))
  ))
}

export function reset() {
  removeKey(SETTINGS_KEY)
  removeKey(BLOCKS_KEY)
}
