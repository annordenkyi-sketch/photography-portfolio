import { formatCedis } from '../../data/packages.js'

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const METHOD = { mtn: 'MTN MoMo', telecel: 'Telecel Cash', airteltigo: 'AirtelTigo Money' }

// Opens a printable receipt for an online deposit in a new tab (print it or
// "Save as PDF" from the browser). Built as a standalone HTML page.
export function openReceipt({ booking, payment, pkgName, slotLabel, studio }) {
  const when = new Date(payment.date)
  const shoot = new Date(`${booking.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const method = payment.method === 'momo' ? METHOD[payment.network] || 'Mobile Money' : 'Card'
  const balance = Math.max(0, booking.totalAmount - payment.amount)
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Receipt ${esc(payment.reference)}</title>
<style>
  body { font-family: Aptos, Inter, system-ui, sans-serif; color: #111827; background: #f3f4f6; margin: 0; padding: 32px 16px; }
  .sheet { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 32px; }
  h1 { margin: 0; font-size: 22px; } .muted { color: #6b7280; } p { margin: 4px 0; }
  .amount { font-size: 34px; font-weight: 600; margin: 24px 0 4px; letter-spacing: -0.02em; }
  dl { display: grid; grid-template-columns: 150px 1fr; gap: 8px 16px; margin: 24px 0 0; padding-top: 20px; border-top: 1px solid #e5e7eb; }
  dt { color: #6b7280; } dd { margin: 0; }
  .demo { margin-top: 24px; padding: 10px 12px; border-radius: 8px; background: #fef3c7; color: #92400e; font-size: 13px; }
  .print { margin-top: 20px; } button { font: inherit; padding: 10px 16px; border-radius: 8px; border: 1px solid #8b6225; background: #8b6225; color: #fff; cursor: pointer; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: 0; } .print { display: none; } }
</style></head><body><div class="sheet">
  <h1>${esc(studio?.name || 'Photography studio')}</h1>
  <p class="muted">Deposit receipt · ${esc(payment.reference)}</p>
  <p class="amount">${esc(formatCedis(payment.amount))}</p>
  <p class="muted">Paid ${esc(when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}, ${esc(when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))} · ${esc(method)}</p>
  <dl>
    <dt>Client</dt><dd>${esc(booking.clientName)}</dd>
    <dt>Package</dt><dd>${esc(pkgName)}</dd>
    <dt>Shoot date</dt><dd>${esc(shoot)}</dd>
    <dt>Time</dt><dd>${esc(slotLabel)}</dd>
    <dt>Location</dt><dd>${esc(booking.location)}</dd>
    <dt>Total price</dt><dd>${esc(formatCedis(booking.totalAmount))}</dd>
    <dt>Deposit paid</dt><dd>${esc(formatCedis(payment.amount))}</dd>
    <dt>Balance due</dt><dd>${esc(formatCedis(balance))} on the shoot day</dd>
  </dl>
  <p class="demo">Demo receipt — no real money was charged.</p>
  <p class="print"><button onclick="window.print()">Print or save as PDF</button></p>
</div></body></html>`
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  window.open(url, '_blank')
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
