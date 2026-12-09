// =========================================================================
// Bookings service — frontend-only prototype.
//
// Reads the sample bookings (built around today, src/mock/demoData.js) and
// overlays any changes stored in localStorage so demo state survives a page
// refresh. Sample records are rebuilt once a day (services/demoSeeds.js);
// bookings added in the admin are kept. Replace the body of each function
// with real API calls when a backend is wired up — the public API
// (getAll/getById/update/add/reset) stays the same.
// =========================================================================
import { demoBookings as seedBookings } from '../mock/demoData.js'
import { refreshOnce, refreshBookings } from './pricingRefresh.js'
import { freshen, markFresh, isSeedId, overlaps } from './demoSeeds.js'
import { readJSON, writeJSON, removeKey } from './demoStorage.js'

const STORAGE_KEY = 'demo:bookings'

const isActive = (b) => b.status !== 'cancelled' && b.status !== 'rejected'

// Today's sample bookings, minus any that would clash with a booking the
// admin added (that one wins the slot).
function seedsClearOf(stored) {
  const mine = stored.filter((b) => !isSeedId(b.id) && isActive(b))
  return seedBookings.filter((s) => !isActive(s) || !mine.some((m) => overlaps(m, s)))
}

function load() {
  const saved = readJSON(STORAGE_KEY)
  if (!Array.isArray(saved)) return seedBookings
  const stored = refreshOnce(STORAGE_KEY, saved, (list) => refreshBookings(list, seedBookings))
  return freshen(STORAGE_KEY, stored, () => seedsClearOf(stored), { save })
}

// Returns false if the browser couldn't save (the admin shows a message).
function save(list) {
  const ok = writeJSON(STORAGE_KEY, list)
  if (ok) markFresh(STORAGE_KEY)
  return ok
}

export function getAll() {
  return load()
}

export function getById(id) {
  return load().find((b) => b.id === id) || null
}

export function update(id, patch) {
  const list = load().map((b) => (b.id === id ? { ...b, ...patch } : b))
  save(list)
  return list.find((b) => b.id === id) || null
}

export function add(booking) {
  const list = load()
  // Random suffix: two bookings saved in the same millisecond can't share an id.
  const id = booking.id || `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  const created = { ...booking, id, createdAt: booking.createdAt || new Date().toISOString() }
  const next = [created, ...list]
  save(next)
  return created
}

export function reset() {
  removeKey(STORAGE_KEY)
}
