// =========================================================================
// "Try the demo" checklist on the Dashboard.
// Remembers which demo steps the visitor has done and whether they hid the
// card. Saved with writeJSON under a `demo:` key, so the card updates live
// and "Reset demo data" can clear it.
// =========================================================================
import { readJSON, writeJSON, removeKey } from './demoStorage.js'

const STORAGE_KEY = 'demo:tour'

export const STEPS = ['accept', 'payment', 'block', 'upload', 'theme']

export function getTour() {
  const saved = readJSON(STORAGE_KEY)
  const done = {}
  for (const step of STEPS) done[step] = Boolean(saved?.done?.[step])
  return { done, hidden: Boolean(saved?.hidden) }
}

export function markDone(step) {
  if (!STEPS.includes(step)) return
  const tour = getTour()
  if (tour.done[step]) return
  writeJSON(STORAGE_KEY, { ...tour, done: { ...tour.done, [step]: true } })
}

export function setHidden(hidden) {
  const tour = getTour()
  if (tour.hidden === Boolean(hidden)) return
  writeJSON(STORAGE_KEY, { ...tour, hidden: Boolean(hidden) })
}

export function reset() {
  removeKey(STORAGE_KEY)
}
