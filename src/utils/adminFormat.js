// Shared formatting for the admin (one place, so every page shows prices,
// payment methods and dates the same way).

// Prices: the site-wide format, e.g. "GH₵ 1,500" (also used on the public
// pages and in notifications).
export { formatCedis } from '../data/packages.js'

export const METHOD_LABEL = {
  momo: 'MoMo',
  card: 'Card',
  cash: 'Cash',
  bank: 'Bank transfer',
}

export function startOfDay(d) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

// A 'YYYY-MM-DD' shoot date as a local Date (new Date('YYYY-MM-DD') would
// read it as UTC midnight, which is the previous day west of Greenwich).
export function fromIsoDate(iso) {
  return new Date(`${iso}T00:00:00`)
}
