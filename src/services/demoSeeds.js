// =========================================================================
// Keeps the demo's sample records current.
//
// The sample bookings, payments and notifications (src/mock/demoData.js)
// are built around today's date. Once a browser has saved demo data, the
// saved copy would otherwise freeze those dates. So once per day (and when
// the sample set itself changes — bump SEED_REVISION) each store swaps its
// sample records for today's set. Records the admin created are kept, apart
// from a few that would now point at a rebuilt sample (see below).
// =========================================================================
import { DEMO_DAY } from '../mock/demoData.js'

// Bump when the sample records change shape or content.
export const SEED_REVISION = 2

// Sample records have three-digit ids (bk_001, pay_001, notif_001); records
// created in the admin get longer ids (bk_lq3x9f…).
export const isSeedId = (id) => /^(bk|pay|notif)_\d{3}$/.test(String(id))

const stampKey = (storageKey) => `${storageKey}:seedDay`
const stampValue = `${SEED_REVISION}:${DEMO_DAY}`

// Returns the stored list with today's sample records, saving it if it
// changed. `seeds()` returns today's sample records (only called when a
// rebuild is due); `keepUser(record)` can drop admin-made records that no
// longer make sense next to the rebuilt samples.
export function freshen(storageKey, stored, seeds, { keepUser = () => true, save } = {}) {
  try {
    if (localStorage.getItem(stampKey(storageKey)) === stampValue) return stored
    const userMade = stored.filter((r) => !isSeedId(r.id) && keepUser(r))
    const next = [...seeds(), ...userMade]
    save(next)
    localStorage.setItem(stampKey(storageKey), stampValue)
    return next
  } catch {
    return stored
  }
}

// Mark a store as current when it is saved for the first time (so the next
// load doesn't rebuild what was just saved).
export function markFresh(storageKey) {
  try { localStorage.setItem(stampKey(storageKey), stampValue) } catch { /* ignore */ }
}

// Do two bookings share a time slot on the same day?
export function overlaps(a, b) {
  return a.date === b.date && (a.slotIds || []).some((s) => (b.slotIds || []).includes(s))
}
