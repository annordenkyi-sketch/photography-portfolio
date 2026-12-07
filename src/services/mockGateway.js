// =========================================================================
// Mock payment provider — DEMO ONLY, nothing is charged.
//
// Stands in for Paystack / Hubtel. paymentsService.initiateDeposit() calls
// charge() and records the result; the booking pop-up never talks to this
// file directly, so going live only means replacing charge().
//
// Card details passed to charge() are used only to pick the test outcome
// below and are never stored, logged or returned.
// =========================================================================

export const MOMO_NETWORKS = [
  { id: 'mtn', label: 'MTN MoMo' },
  { id: 'telecel', label: 'Telecel Cash' },
  { id: 'airteltigo', label: 'AirtelTigo Money' },
]

// Test outcomes shown as hints in the checkout.
export const TEST_CARD_SUCCESS = '4084 0840 8408 4081'
export const TEST_CARD_DECLINED = '4000 0000 0000 0002'
export const TEST_MOMO_TIMEOUT = '024 000 0000'

const MOMO_WAIT_MS = 3500
const CARD_WAIT_MS = 2000

const digitsOnly = (s) => String(s || '').replace(/\D/g, '')

// "024 123 4567" / "+233 24 123 4567" → "+233241234567"; anything else → null.
export function normaliseGhanaPhone(text) {
  const d = digitsOnly(text)
  if (/^0\d{9}$/.test(d)) return `+233${d.slice(1)}`
  if (/^233\d{9}$/.test(d)) return `+${d}`
  return null
}

export function luhnValid(number) {
  const d = digitsOnly(number)
  if (d.length < 12) return false
  let sum = 0
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i])
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9 }
    sum += n
  }
  return sum % 10 === 0
}

// Format checks only (no real validation with a bank). Returns
// { field: message } for each problem; empty object = fine.
export function validateCard({ number, expiry, cvv, name }) {
  const errors = {}
  const d = digitsOnly(number)
  if (!d) errors.number = 'Enter the card number.'
  else if (d.length !== 16 || !luhnValid(d)) errors.number = 'That card number doesn’t look right.'
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(expiry || '').trim())
  if (!m) errors.expiry = 'Use MM/YY.'
  else {
    const month = Number(m[1]); const year = 2000 + Number(m[2])
    const now = new Date()
    if (month < 1 || month > 12) errors.expiry = 'Use MM/YY.'
    else if (year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)) errors.expiry = 'This card has expired.'
  }
  if (!/^\d{3}$/.test(String(cvv || '').trim())) errors.cvv = '3 digits.'
  if (!String(name || '').trim()) errors.name = 'Enter the name on the card.'
  return errors
}

export function validateMomo({ network, phone }) {
  const errors = {}
  if (!MOMO_NETWORKS.some((n) => n.id === network)) errors.network = 'Choose your network.'
  if (!normaliseGhanaPhone(phone)) errors.phone = 'Enter a Ghana number, e.g. +233 24 123 4567.'
  return errors
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Charges `amount` (GH₵) with `method` and resolves to
// { ok: true, providerRef } or { ok: false, reason: 'declined' | 'timeout' | 'invalid' }.
//
// GOING LIVE: replace the body with the real provider, e.g. Paystack —
// initialise a transaction on your server (secret key never in the browser),
// open Paystack's checkout / charge MoMo, then verify the transaction on the
// server and resolve with its reference. paymentsService and the screens
// stay the same.
export async function charge({ amount, method }) {
  if (!(amount > 0)) return { ok: false, reason: 'invalid' }
  if (method?.type === 'momo') {
    if (Object.keys(validateMomo(method)).length) return { ok: false, reason: 'invalid' }
    await wait(MOMO_WAIT_MS)
    if (normaliseGhanaPhone(method.phone) === normaliseGhanaPhone(TEST_MOMO_TIMEOUT)) return { ok: false, reason: 'timeout' }
    return { ok: true, providerRef: `momo_${Date.now().toString(36)}` }
  }
  if (method?.type === 'card') {
    if (Object.keys(validateCard(method)).length) return { ok: false, reason: 'invalid' }
    await wait(CARD_WAIT_MS)
    if (digitsOnly(method.number) === digitsOnly(TEST_CARD_DECLINED)) return { ok: false, reason: 'declined' }
    return { ok: true, providerRef: `card_${Date.now().toString(36)}` }
  }
  return { ok: false, reason: 'invalid' }
}
