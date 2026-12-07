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

// Is this date before today (local time)?
export function isPastDate(date) {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return date < today
}

export function getPackageSlotCount(packageName) {
  const settings = loadSettings()
  return settings.packageSlots?.[packageName] || fallbackSlotCount(packageName)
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
      (b) => b.id !== ignoreBookingId && b.date === date && Array.isArray(b.slotIds) && b.slotIds.includes(slot.id),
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

/**
 * Returns the list of starting slots on a date that have `slotsNeeded`
 * consecutive available slots. Used by the public booking picker and the
 * admin add/reschedule pickers. Past dates have none.
 */
export function getAvailableRuns(date, slotsNeeded = 1, options) {
  if (isPastDate(date) || !isWorkingDay(date) || isDayBlocked(date)) return []
  const statuses = getDaySlotStatuses(date, options)
  const runs = []
  for (let i = 0; i <= statuses.length - slotsNeeded; i++) {
    const chunk = statuses.slice(i, i + slotsNeeded)
    if (chunk.every((s) => s.status === 'available')) {
      runs.push({
        startSlot: chunk[0].slot,
        slotIds: chunk.map((s) => s.slot.id),
        label: slotsNeeded === 1
          ? chunk[0].slot.label
          : `${chunk[0].slot.start} – ${chunk[chunk.length - 1].slot.end}`,
      })
    }
  }
  return runs
}

export function isDateBookable(date, slotsNeeded = 1) {
  return getAvailableRuns(date, slotsNeeded).length > 0
}

/**
 * Other active bookings already holding any of this booking's slots
 * (used before accepting a request).
 */
export function findClashes(booking) {
  return bookingsService.getAll().filter((b) => (
    b.id !== booking.id
    && holdsFirmly(b)
    && b.date === booking.date
    && (b.slotIds || []).some((s) => (booking.slotIds || []).includes(s))
  ))
}

export function reset() {
  removeKey(SETTINGS_KEY)
  removeKey(BLOCKS_KEY)
}
