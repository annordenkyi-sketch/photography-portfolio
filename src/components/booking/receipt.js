import { formatCedis } from '../../data/packages.js'
import { CANCELLATION_NOTE } from './DepositReview.jsx'

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const METHOD = { mtn: 'MTN MoMo', telecel: 'Telecel Cash', airteltigo: 'AirtelTigo Money' }

// A payment slip, like the MoMo / Paystack receipts clients already know:
// it fits one phone screen (easy to screenshot) and widens to A4 for print.
const STYLES = `
  :root {
    --ink: #1b1612; --muted: #6b5f52; --rule: #ece4d7; --paper: #faf7f1; --page: #efebe4;
    --amber: #b8853d; --amber-strong: #8b6225; --green: #23633a; --balance: #f6ecdc;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px 12px 40px; background: var(--page); color: var(--ink);
    font-family: Aptos, Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 14.5px; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  p { margin: 0; }

  .rc-slip {
    max-width: 420px; margin: 0 auto; background: #fff; border-radius: 16px; overflow: hidden;
    box-shadow: 0 1px 2px rgba(27,22,18,0.06), 0 14px 34px -20px rgba(27,22,18,0.45);
  }

  .rc-top { padding: 26px 22px 20px; background: var(--paper); text-align: center; }
  .rc-tick {
    width: 48px; height: 48px; border-radius: 50%; background: var(--green); color: #fff;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .rc-status { margin-top: 10px; font-weight: 600; color: var(--green); font-size: 14px; }
  .rc-amount { margin-top: 2px; font-size: 38px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; font-variant-numeric: tabular-nums; }
  .rc-ref {
    display: inline-block; margin-top: 8px; padding: 4px 12px; border-radius: 999px; background: #fff;
    border: 1px solid #e3d9c8; font-weight: 600; font-size: 13px; letter-spacing: 0.04em;
  }
  .rc-when { margin-top: 8px; color: var(--muted); font-size: 13px; }

  .rc-tear { position: relative; margin: 0 16px; border-top: 2px dashed #e0d6c6; }
  .rc-tear::before, .rc-tear::after {
    content: ''; position: absolute; top: -10px; width: 18px; height: 18px; border-radius: 50%; background: var(--page);
  }
  .rc-tear::before { left: -26px; }
  .rc-tear::after { right: -26px; }

  .rc-body { padding: 14px 22px 20px; }
  .rc-rows { display: grid; grid-template-columns: 1fr; column-gap: 32px; margin: 0; font-variant-numeric: tabular-nums; }
  .rc-rows > div { display: flex; justify-content: space-between; gap: 16px; padding: 6px 0; }
  .rc-rows dt { color: var(--muted); flex-shrink: 0; }
  .rc-rows dd { margin: 0; text-align: right; overflow-wrap: anywhere; }

  .rc-balance {
    margin-top: 10px; padding: 12px 14px; border-radius: 10px; background: var(--balance);
    display: flex; justify-content: space-between; align-items: center; gap: 12px; font-weight: 600;
  }
  .rc-balance strong { font-size: 19px; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; white-space: nowrap; }

  .rc-studio { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--rule); text-align: center; font-size: 12.5px; color: var(--muted); }
  .rc-studio .rc-name { color: var(--ink); font-weight: 600; font-size: 14px; }
  .rc-studio .rc-policy { margin-top: 8px; font-size: 12px; }

  .rc-actions { max-width: 420px; margin: 16px auto 0; text-align: center; }
  .rc-actions button {
    font: inherit; font-weight: 600; width: 100%; min-height: 48px; padding: 12px 18px; border-radius: 10px;
    border: 0; background: var(--amber-strong); color: #fff; cursor: pointer;
    transition: background-color 160ms ease, transform 160ms ease;
  }
  .rc-actions button:hover { background: #74511d; }
  .rc-actions button:active { transform: scale(0.97); }
  .rc-actions button:focus-visible { outline: 2px solid var(--amber); outline-offset: 3px; }
  .rc-demo { margin-top: 10px; font-size: 12.5px; color: #7a5212; }

  @media (prefers-reduced-motion: reduce) {
    .rc-actions button { transition: none; }
    .rc-actions button:active { transform: none; }
  }

  @page { size: A4; margin: 14mm; }
  @media print {
    body { background: #fff; padding: 0; font-size: 13.5px; }
    .rc-actions { display: none; }
    .rc-slip { max-width: none; box-shadow: none; border: 1px solid var(--rule); }
    .rc-tear::before, .rc-tear::after { background: #fff; border: 1px solid var(--rule); }
    .rc-top { padding: 28px 32px 22px; }
    .rc-body { padding: 18px 32px 24px; }
    /* fill each column top to bottom: booking details left, money right */
    .rc-rows { grid-template-columns: 1fr 1fr; grid-template-rows: repeat(4, auto); grid-auto-flow: column; }
    .rc-rows > div { border-bottom: 1px solid var(--rule); }
  }
`

// Opens a printable receipt for an online deposit in a new tab (print it or
// "Save as PDF" from the browser). Built as a standalone HTML page.
export function openReceipt({ booking, payment, pkgName, slotLabel, studio }) {
  const when = new Date(payment.date)
  const shoot = new Date(`${booking.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const paidOn = `${when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  const method = payment.method === 'momo' ? METHOD[payment.network] || 'Mobile Money' : 'Card'
  const balance = Math.max(0, booking.totalAmount - payment.amount)
  const studioName = studio?.name || 'Photography studio'
  const contact = [studio?.phone, studio?.email].filter(Boolean).join(' · ')
  const rows = [
    ['Client', booking.clientName],
    ['Package', pkgName],
    ['Shoot date', shoot],
    ['Time', slotLabel],
    ['Location', booking.location],
    ['Package total', formatCedis(booking.totalAmount)],
    ['Deposit paid', formatCedis(payment.amount)],
  ]

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Receipt ${esc(payment.reference)} · ${esc(studioName)}</title>
<style>${STYLES}</style></head><body>
<main class="rc-slip">
  <header class="rc-top">
    <span class="rc-tick" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
    </span>
    <h1 class="rc-status" style="margin:10px 0 0;font-size:14px">Deposit paid</h1>
    <p class="rc-amount">${esc(formatCedis(payment.amount))}</p>
    <p><span class="rc-ref">${esc(payment.reference)}</span></p>
    <p class="rc-when">${esc(paidOn)} · ${esc(method)}</p>
  </header>
  <div class="rc-tear" aria-hidden="true"></div>
  <section class="rc-body">
    <dl class="rc-rows">
      ${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('\n      ')}
    </dl>
    <div class="rc-balance"><span>Balance on shoot day</span><strong>${esc(formatCedis(balance))}</strong></div>
    <footer class="rc-studio">
      <p class="rc-name">${esc(studioName)}</p>
      ${contact ? `<p>${esc(contact)}</p>` : ''}
      <p class="rc-policy">${esc(CANCELLATION_NOTE)}</p>
    </footer>
  </section>
</main>
<div class="rc-actions">
  <button type="button" onclick="window.print()">Print or save as PDF</button>
  <p class="rc-demo">Demo receipt — no real money was charged</p>
</div>
</body></html>`
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  window.open(url, '_blank')
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
