// =========================================================================
// Notifications service — frontend-only prototype.
// Same localStorage overlay pattern as the other admin services. Saving
// tells the app the data changed (bell count, lists); adding one also
// dispatches ADD_EVENT so the admin layout can show a toast.
// =========================================================================
import { demoNotifications as seedNotifications } from '../mock/demoData.js'
import { refreshOnce, refreshFromSeed } from './pricingRefresh.js'
import { freshen, markFresh, isSeedId } from './demoSeeds.js'
import * as bookingsService from './bookingsService.js'
import * as paymentsService from './paymentsService.js'
import { readJSON, writeJSON, removeKey } from './demoStorage.js'

const STORAGE_KEY = 'demo:notifications'
const ADD_EVENT = 'perry:notification-added'

function emit(name, detail) {
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }))
  } catch {
    /* non-browser */
  }
}

// Today's sample notifications whose booking/payment exists.
function seedsWithTargets() {
  const bookings = new Set(bookingsService.getAll().map((b) => b.id))
  const payments = new Set(paymentsService.getAll().map((p) => p.id))
  return seedNotifications.filter((n) => (
    n.targetType === 'booking' ? bookings.has(n.targetId)
      : n.targetType === 'payment' ? payments.has(n.targetId)
        : true
  ))
}

function load() {
  const saved = readJSON(STORAGE_KEY)
  if (!Array.isArray(saved)) return seedsWithTargets()
  const stored = refreshOnce(STORAGE_KEY, saved, (list) => refreshFromSeed(list, seedNotifications, ['message']))
  // Admin-made notifications about a sample record (e.g. a reminder or a
  // cancellation) go with that record's daily rebuild.
  return freshen(STORAGE_KEY, stored, seedsWithTargets, { keepUser: (x) => !isSeedId(x.targetId), save })
}

function save(list) {
  const ok = writeJSON(STORAGE_KEY, list)
  if (ok) markFresh(STORAGE_KEY)
  return ok
}

export function getAll() {
  return load().slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function getUnreadCount() {
  return load().filter((n) => !n.readAt).length
}

export function add(notification) {
  const list = load()
  // Time + a random part, so two added in the same millisecond can't clash.
  const id = notification.id || `notif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const created = {
    type: 'system',
    createdAt: new Date().toISOString(),
    readAt: null,
    ...notification,
    id,
  }
  save([created, ...list])
  // Same-tab subscriber: the toast host.
  emit(ADD_EVENT, created)
  return created
}

export function markRead(id) {
  const list = load().map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
  save(list)
}

export function markAllRead() {
  const now = new Date().toISOString()
  save(load().map((n) => (n.readAt ? n : { ...n, readAt: now })))
}

export function reset() {
  removeKey(STORAGE_KEY)
}

export const ADD_EVENT_NAME = ADD_EVENT
export const STORAGE_KEY_NAME = STORAGE_KEY
