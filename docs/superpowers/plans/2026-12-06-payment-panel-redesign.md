# Payment Panel Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restructure the admin payment side panel into a clear top-to-bottom story: what came in → for which booking → where it stands → what else this client paid.

**Architecture:** Rewrite the render of `PaymentDetailDrawer` (data reads, scroll lock, focus, Escape, refund form and receipt stay). The panel keeps the shown payment in its own state so history rows can switch it. New CSS under a `pd-` prefix replaces the drawer's body styles.

**Tech Stack:** React 19, React Router 7, plain CSS tokens in `src/index.css`.

**Spec:** `docs/superpowers/specs/2026-12-06-payment-panel-redesign-design.md`

## Global Constraints

- No new dependencies; plain CSS with existing tokens; light and dark mode; 390 px width without sideways scroll; 44 px tap targets on touch.
- No git commit or push until the owner says so.
- Balances use `paymentsService.getBookingPaid` / `getBookingBalance` (rounded).
- Don't change the Payments list, the receipt, or how refunds/payments are stored.

## How tests run here

Playwright checks via the MCP `browser_run_code_unsafe` tool against the running dev server `http://localhost:5180`, using the shared `fresh(page)` login helper from `.superpowers/sdd/2026-12-05-admin-demo-polish/helper.txt`. Every task ends with `npm run build` and `npx oxlint` (0 errors; 14 pre-existing warnings).

## Review Focus

1. A payment whose booking was deleted or never existed (`booking` null) — the panel must still render the summary and actions without the client card, balance or history, and not crash.
2. A payment with no note and no refund — no empty quote line or empty notice box.
3. Switching to another payment from the history, then refunding it — the refund applies to the switched payment, not the one the panel opened with.
4. A booking with a total of 0 — the progress bar must not divide by zero (show full, "Cleared").
5. Long client names / locations at 390 px — wrap, never push "Open booking" or the panel sideways.

---

### Task 1: Restructured panel

**Files:**
- Modify: `src/components/admin/PaymentDetailDrawer.jsx`
- Modify: `src/index.css` (payment drawer section)
- Test: `.superpowers/sdd/2026-12-06-payment-panel-redesign/check-pd.js`

**Interfaces:**
- Consumes: `PaymentDetailDrawer({ paymentId, onClose })` (unchanged props); `paymentsService.getBookingPaid(id)`, `getBookingBalance(booking)`, `refund(id, reason)`; `useDemoData`; `useNavigate` from react-router-dom.
- Produces (selectors the check relies on):
  - `.pd-summary` header: label text `Payment received` / `Refunded payment`; `.pd-amount`; `.pd-meta` containing method, date and `Ref <id>`; `.pd-note` only when a note exists.
  - `.pd-refund-notice` (refunded only) containing the reason.
  - `.pd-client` card with the client name, link/button **"Open booking"** (navigates to `/admin/bookings?open=<bookingId>`), a **"WhatsApp"** link (`https://wa.me/<digits>`).
  - `.pd-balance` with `[role=progressbar]` (`aria-valuenow` = paid, `aria-valuemax` = total) and status text `Cleared` or `GH₵ X still owed`.
  - `.pd-history` heading `Payments from <client> (<n>)`; rows are buttons `.pd-history-row`, the shown one has `aria-current="true"` and the text `This payment`.
  - Footer: **Refund** (hidden when refunded) and **View receipt**; no **Close** button.

- [ ] **Step 1: Write the failing check** `check-pd.js`:

```js
// fresh(page) login helper, then:
// pick a client with ≥2 payments on one booking, open the first via /admin/payments?open=<id>
assert(await drawer.locator('.pd-summary').innerText() includes 'Payment received')
assert((await drawer.innerText()).split(payId).length - 1 === 1)           // reference shown once
assert(await drawer.getByRole('button', { name: 'Close', exact: true }).count() === 0)
assert(await drawer.locator('.pd-client').getByRole('link', { name: 'WhatsApp' }).getAttribute('href') matches /^https:\/\/wa\.me\/\d+$/)
assert(await drawer.locator('[role=progressbar]').getAttribute('aria-valuemax') === String(total))
assert(await drawer.locator('.pd-history-row[aria-current="true"]').innerText() includes 'This payment')
// RF2: no note → no .pd-note; not refunded → no .pd-refund-notice
// RF3: click the other history row → .pd-amount changes; Refund → reason → confirm → .pd-refund-notice shows reason and the
//      refunded payment id equals the switched one (check storage)
// Open booking → URL /admin/bookings and dialog[open] heading == client name
// RF1: payment whose bookingId is unknown (add via service) → panel renders .pd-summary, no .pd-client, no crash
// RF4: booking with totalAmount 0 → progressbar aria-valuenow/max finite, status 'Cleared'
// RF5 at 390px: long client name (update booking) → no horizontal scroll in drawer or page
```

- [ ] **Step 2: Run it** — Expected: FAIL (`.pd-summary` missing).
- [ ] **Step 3: Implement** the structure from the spec in `PaymentDetailDrawer.jsx` (state `shownId` initialised from `paymentId`; reset refund form when it changes) and the `pd-` styles in `index.css`; remove the old Payment/Booking label lists, the old balance box and Close button.
- [ ] **Step 4: Run the check** — Expected: `PASS`. Re-run the earlier admin suite (`.superpowers/sdd/2026-12-05-admin-demo-polish/check3.js`, `task7-desktop-dark.js`, `task7-phone.js`) — Expected: PASS (update their drawer selectors only if they referenced removed markup, with a ledger ruling). Screenshots light/dark/390 px. Build + lint pass.
- [ ] **Step 5:** No commit (owner's rule).
