// =========================================================================
// Shared browser storage for the demo admin.
//
// - readJSON(key): parses a localStorage value, cached until the stored text
//   changes, so pages that read the same data many times per render (the
//   calendar asks for every day of the month) don't re-parse it each time.
// - writeJSON(key, value): saves, then tells the app the data changed.
//   Returns false when the browser refuses to save (storage full, private
//   mode) and raises a STORAGE_ERROR event the admin shows as a message.
// - useDemoData(read): React hook that re-reads whenever any demo data
//   changes (this tab or another), via useSyncExternalStore — React's
//   recommended way to subscribe to an external store.
// =========================================================================
import { useMemo, useSyncExternalStore } from 'react'

const CHANGE_EVENT = 'perry:demo-data-changed'
export const STORAGE_ERROR_EVENT = 'perry:storage-error'

let version = 0
let queued = false
const cache = new Map() // key -> { raw, value }

// The version moves at once; the event goes out a tick later, so a save
// made while a page is rendering (the daily sample refresh) doesn't update
// other components mid-render, and several saves send one event.
export function notifyChange() {
  version += 1
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    try { window.dispatchEvent(new Event(CHANGE_EVENT)) } catch { /* non-browser */ }
  })
}

export function readJSON(key) {
  let raw = null
  try { raw = localStorage.getItem(key) } catch { return null }
  if (raw === null) return null
  const hit = cache.get(key)
  if (hit && hit.raw === raw) return hit.value
  try {
    const value = JSON.parse(raw)
    cache.set(key, { raw, value })
    return value
  } catch {
    return null
  }
}

export function writeJSON(key, value) {
  try {
    const raw = JSON.stringify(value)
    localStorage.setItem(key, raw)
    cache.set(key, { raw, value })
    notifyChange()
    return true
  } catch (err) {
    try { window.dispatchEvent(new CustomEvent(STORAGE_ERROR_EVENT, { detail: { key, error: err } })) } catch { /* ignore */ }
    return false
  }
}

export function removeKey(key) {
  try { localStorage.removeItem(key) } catch { /* ignore */ }
  cache.delete(key)
  notifyChange()
}

/* --- React subscription ------------------------------------------------ */

function subscribe(onChange) {
  // Another tab changed the demo data.
  const onStorage = (e) => {
    if (e.key && !e.key.startsWith('demo:')) return
    version += 1
    onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

const getVersion = () => version

// The current data-version number; changes whenever demo data changes.
export function useDemoVersion() {
  return useSyncExternalStore(subscribe, getVersion, getVersion)
}

// Re-run `read` whenever demo data changes. `read` should only read from
// the services (it isn't a dependency itself).
export function useDemoData(read) {
  const v = useDemoVersion()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(read, [v])
}
