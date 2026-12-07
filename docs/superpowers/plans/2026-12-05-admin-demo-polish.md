# Admin Demo Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the admin demo's walkthrough story work end to end (accept → record payment → receipt → refund), guide a prospect exploring alone, and fix the visible rough edges.

**Architecture:** Two small service additions (`paymentsService.recordPayment`, a new `demoTour` service) carry the rules; the UI changes reuse the existing in-modal action views, drawer, `useDemoData` subscriptions and toasts. Data stays in `localStorage` via `writeJSON`, so every page updates live.

**Tech Stack:** React 19, Vite 8, React Router 7, plain CSS with the theme tokens in `src/index.css`.

**Spec:** `docs/superpowers/specs/2026-12-05-admin-demo-polish-design.md`

## Global Constraints

- No new dependencies.
- No `git commit`, `git push`, branch or tag until the owner explicitly says so. Every "commit" step in this plan is replaced by: leave the change in the working tree.
- Plain CSS using existing tokens (`--color-*`, `--admin-*`); everything works in light and dark mode and at 390 px width with 44 px tap targets.
- Reuse: `AdminModal`, in-modal `action` views, `useToast`, `useConfirm`, `useDemoData`, `writeJSON`, `formatCedis`, `METHOD_LABEL`.
- Nothing leaves the browser (no real messages); no public-site changes.
- `prefers-reduced-motion` respected for anything animated (nothing new needs motion).

## How tests run here

The project has no test runner. Each task's "test" is a Playwright check run with the Playwright MCP tool `browser_run_code_unsafe` against the dev server already running at `http://localhost:5180` (do not start another). Service-level checks import modules straight from Vite in the page: `await page.evaluate(() => import('/src/services/x.js').then(...))`.

Shared helper, pasted at the top of every check:

```js
const BASE = 'http://localhost:5180'
async function fresh(page) { // clean demo state, logged in
  await page.goto(BASE + '/admin/login')
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.goto(BASE + '/admin/login')
  await page.fill('#admin-email', 'demo@studio.com')
  await page.fill('#admin-password', 'demo1234')
  await page.click('button[type=submit]')
  await page.waitForURL('**/admin/dashboard')
}
const assert = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg) }
```

Every task ends with `npm run build` and `npm run lint` (Expected: build succeeds; lint reports 0 errors).

## Review Focus

1. Recording a payment on a booking whose sample data is rebuilt daily (seed booking ids) — the payment must survive a page reload the same day and the balance must stay right.
2. Opening the booking modal from the dashboard while a payment is recorded — the dashboard stats behind the modal must update without a reload.
3. Refunding the only payment of a booking that was "Paid" — Record payment must reappear on that booking with the full balance.
4. Typing a decimal or empty amount (e.g. `""`, `"12.5"`, `"1e3"`) — empty is refused; decimals are allowed and shown as cedis; nothing becomes `NaN`.
5. A prospect who changed the login in Settings, logs out, and returns — the demo hint must not show the wrong password.

Each is pinned by a check in the owning task (marked **RF1–RF5**).

---

### Task 1: Services — `recordPayment`, `demoTour`, `hasCustomCredentials`

**Files:**
- Modify: `src/services/paymentsService.js`
- Create: `src/services/demoTour.js`
- Modify: `src/services/authService.js`

**Interfaces:**
- Produces:
  - `paymentsService.suggestPayment(booking) -> { balance: number, deposit: number, suggested: number }` — `deposit` = round(package.amount × depositPercent / 100) from `packages` in `src/data/packages.js` (0 if the package isn't found), capped at `balance`; `suggested` = `deposit` if nothing paid yet and `deposit > 0`, else `balance`.
  - `paymentsService.recordPayment({ bookingId, amount, method, day }) -> payment` — `day` is `'YYYY-MM-DD'`. Throws `Error` with these exact messages: `'Enter an amount above zero.'` (empty, NaN, ≤ 0), `'That is more than the balance of GH₵ X.'` (uses `formatCedis`), `'The payment date can’t be in the future.'`, `'Pick a payment method.'` (not a `METHOD_LABEL` key), `'This booking can’t take payments.'` (status not confirmed/completed, or not found). Stores `date` = `day` at the current local time of day as ISO; `status` = `'paid'` if it clears the balance else `'deposit_paid'`. Amount rounded to 2 decimals.
  - `demoTour.STEPS = ['accept', 'payment', 'block', 'upload', 'theme']`
  - `demoTour.getTour() -> { done: Record<step, boolean>, hidden: boolean }`
  - `demoTour.markDone(step: string) -> void` (no-op for unknown steps or already done)
  - `demoTour.setHidden(hidden: boolean) -> void`
  - `demoTour.reset() -> void`
  - storage key `'demo:tour'`, written with `writeJSON` / `removeKey`.
  - `authService.hasCustomCredentials() -> boolean` — true when `demo:adminCredentials` is stored.

- [ ] **Step 1: Write the failing check**

```js
async (page) => {
  /* helper */
  await fresh(page)
  const r = await page.evaluate(async () => {
    const P = await import('/src/services/paymentsService.js')
    const B = await import('/src/services/bookingsService.js')
    const T = await import('/src/services/demoTour.js')
    const A = await import('/src/services/authService.js')
    const b = B.getAll().find((x) => x.status === 'confirmed' && P.getBookingPaid(x.id) === 0)
    const s = P.suggestPayment(b)
    const errs = []
    for (const bad of [{ amount: '' }, { amount: 0 }, { amount: -5 }, { amount: s.balance + 1 }, { amount: 10, day: '2999-01-01' }, { amount: 10, method: 'cheque' }]) {
      try { P.recordPayment({ bookingId: b.id, method: 'momo', day: new Date().toISOString().slice(0, 10), ...bad }); errs.push('accepted') } catch (e) { errs.push(e.message) }
    }
    const today = new Date(); const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    const dep = P.recordPayment({ bookingId: b.id, amount: s.deposit, method: 'momo', day })
    const rest = P.recordPayment({ bookingId: b.id, amount: P.suggestPayment(b).balance, method: 'cash', day })
    T.markDone('payment'); T.markDone('nope')
    const pending = B.getAll().find((x) => x.status === 'pending')
    let pendingErr = ''; try { P.recordPayment({ bookingId: pending.id, amount: 10, method: 'momo', day }) } catch (e) { pendingErr = e.message }
    return { s, errs, depStatus: dep.status, restStatus: rest.status, after: P.suggestPayment(b).balance, tour: T.getTour(), custom: A.hasCustomCredentials(), pendingErr }
  })
  assert(r.s.deposit > 0 && r.s.suggested === r.s.deposit && r.s.deposit <= r.s.balance, 'deposit suggested first')
  assert(r.errs[0] === 'Enter an amount above zero.' && r.errs[1] === r.errs[0] && r.errs[2] === r.errs[0], 'zero/empty/negative refused')
  assert(r.errs[3].startsWith('That is more than the balance of'), 'over balance refused')
  assert(r.errs[4] === 'The payment date can’t be in the future.', 'future refused')
  assert(r.errs[5] === 'Pick a payment method.', 'bad method refused')
  assert(r.depStatus === 'deposit_paid' && r.restStatus === 'paid' && r.after === 0, 'statuses + balance')
  assert(r.tour.done.payment === true && r.tour.hidden === false && Object.keys(r.tour.done).length === 5, 'tour')
  assert(r.custom === false, 'default creds')
  assert(r.pendingErr === 'This booking can’t take payments.', 'pending refused')
  return 'PASS'
}
```

- [ ] **Step 2: Run it** — Expected: FAIL (`suggestPayment is not a function` / module `demoTour.js` not found).

- [ ] **Step 3: Implement** the three service changes above. `demoTour.getTour()` fills missing step keys with `false` so old stored shapes still work.

- [ ] **Step 4: Run the check** — Expected: `'PASS'`. Then `npm run build` and `npm run lint` — Expected: success, 0 errors.

- [ ] **Step 5:** No commit (owner's rule).

---

### Task 2: Booking modal — record payment, receipts, WhatsApp, accept tick

**Files:**
- Modify: `src/components/admin/BookingDetailModal.jsx`
- Modify: `src/index.css` (admin booking-modal section: payment form, receipt link, WhatsApp link)

**Interfaces:**
- Consumes: `suggestPayment`, `recordPayment`, `demoTour.markDone` (Task 1); `notificationsService.add({ type: 'payment_received', message, targetType: 'payment', targetId })`; `PaymentReceiptModal({ payment, booking, onClose })`.
- Produces: in-modal `action === 'payment'` view; button text **"Record payment"**; form ids `#pay-amount`, `#pay-method`, `#pay-day`; submit text **"Save payment"**; each payment row has a button **"Receipt"**; Contact has a link with text **"WhatsApp"**.

Behaviour (from the spec):
- The modal reads `booking` and `payments` through `useDemoData` so it re-renders after saves.
- "Record payment" shows when status is `confirmed`/`completed` and balance > 0.
- Form prefill: `suggested`; hint line `Balance GH₵ X · deposit GH₵ Y`; method default `momo`; day default today with `max` = today. Errors from `recordPayment` show in a `role="alert"` paragraph.
- On save: add the notification (`"{Client} paid a GH₵ X deposit by MoMo"` when `deposit_paid`, else `"{Client} paid GH₵ X by MoMo"`), `demoTour.markDone('payment')`, call `onChanged('Recorded GH₵ X from {Client}.')` **without closing**, return to the details view.
- `handleAccept` success also calls `demoTour.markDone('accept')`.
- WhatsApp: `https://wa.me/` + phone digits only, `target="_blank" rel="noopener noreferrer"`.

- [ ] **Step 1: Write the failing check**

```js
async (page) => {
  /* helper */
  await fresh(page)
  await page.goto(BASE + '/admin/bookings?status=pending')
  await page.locator('.admin-table tbody tr').first().click()
  await page.getByRole('button', { name: 'Accept' }).click()
  // reopen the now-confirmed booking (same client name)
  await page.goto(BASE + '/admin/bookings?status=confirmed')
  await page.locator('.admin-table tbody tr').first().click()
  const modal = page.locator('dialog[open]')
  assert(await modal.getByRole('link', { name: 'WhatsApp' }).getAttribute('href').then((h) => /^https:\/\/wa\.me\/\d{9,}$/.test(h)), 'whatsapp href')
  await modal.getByRole('button', { name: 'Record payment' }).click()
  await page.fill('#pay-amount', '')
  await modal.getByRole('button', { name: 'Save payment' }).click()
  assert(await modal.getByRole('alert').innerText() === 'Enter an amount above zero.', 'RF4 empty refused')
  await page.fill('#pay-amount', '12.5')
  await modal.getByRole('button', { name: 'Save payment' }).click()
  await page.waitForTimeout(300)
  assert(await modal.isVisible(), 'modal stays open')
  assert((await modal.locator('.payment-totals').innerText()).includes('12.5'), 'paid updates')
  assert(await page.locator('.admin-topbar-badge').isVisible(), 'bell count')
  await modal.getByRole('button', { name: 'Receipt' }).first().click()
  assert(await page.locator('.receipt-sheet').isVisible(), 'receipt opens')
  await page.keyboard.press('Escape')
  await page.reload()                                           // RF1: survives reload
  const tour = await page.evaluate(() => JSON.parse(localStorage.getItem('demo:tour')))
  assert(tour.done.accept && tour.done.payment, 'tour ticks')
  return 'PASS'
}
```

- [ ] **Step 2: Run it** — Expected: FAIL (no "WhatsApp" link).
- [ ] **Step 3: Implement** as described.
- [ ] **Step 4: Run the check** — Expected: `'PASS'`. RF1 extra: after the reload, open the same booking again and confirm Paid still shows `12.5`. Build + lint pass.
- [ ] **Step 5:** No commit.

---

### Task 3: Payment drawer — refund

**Files:**
- Modify: `src/components/admin/PaymentDetailDrawer.jsx`
- Modify: `src/index.css` (drawer section)

**Interfaces:**
- Consumes: `paymentsService.refund(id, reason)`.
- Produces: button **"Refund"** (hidden when already refunded); confirm area with textarea `#refund-reason` (required), **"Back"**, and danger button **"Refund GH₵ X"** (disabled until a reason is typed).

The drawer reads `payment`, `booking` and `clientPayments` through `useDemoData` instead of `useMemo` on the id.

- [ ] **Step 1: Write the failing check**

```js
async (page) => {
  /* helper */
  await fresh(page)
  await page.goto(BASE + '/admin/payments')
  await page.locator('.admin-table tbody tr').first().click()
  const drawer = page.locator('.drawer-panel, [role=dialog]').last()
  await drawer.getByRole('button', { name: 'Refund', exact: true }).click()
  const confirmBtn = drawer.getByRole('button', { name: /^Refund GH₵/ })
  assert(await confirmBtn.isDisabled(), 'needs reason')
  await page.fill('#refund-reason', 'Shoot cancelled by client')
  await confirmBtn.click()
  await page.waitForTimeout(200)
  assert((await drawer.innerText()).includes('Shoot cancelled by client'), 'reason shown')
  assert(await drawer.getByRole('button', { name: 'Refund', exact: true }).count() === 0, 'no second refund')
  return 'PASS'
}
```

RF3 check (add to the same run): pick a booking whose only payment is `paid` (via `page.evaluate` on the services), refund that payment through the drawer, open the booking from Bookings, assert **"Record payment"** is visible and the Balance equals the booking total.

- [ ] **Step 2: Run it** — Expected: FAIL (no Refund button). Note: the drawer selector may need adjusting to the drawer's real class; read the component's markup first.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: `'PASS'` (both parts). Build + lint pass.
- [ ] **Step 5:** No commit.

---

### Task 4: Login — demo hint and show-password

**Files:**
- Modify: `src/pages/admin/AdminLogin.jsx`
- Modify: `src/index.css` (admin login section)

**Interfaces:**
- Consumes: `DEMO_ADMIN` (`src/data/adminAccount.js`), `authService.hasCustomCredentials()`.
- Produces: note text `Demo login: demo@studio.com · demo1234` (values from `DEMO_ADMIN`), text button **"Fill in demo login"** (fills, does not submit), toggle button inside the password field with `aria-pressed` and label **"Show password"** / **"Hide password"**.

- [ ] **Step 1: Write the failing check**

```js
async (page) => {
  /* helper */
  await page.goto(BASE + '/admin/login')
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() }); await page.reload()
  await page.getByRole('button', { name: 'Fill in demo login' }).click()
  assert(await page.inputValue('#admin-email') === 'demo@studio.com', 'filled email')
  await page.getByRole('button', { name: 'Show password' }).click()
  assert(await page.getAttribute('#admin-password', 'type') === 'text', 'shown')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await page.click('button[type=submit]'); await page.waitForURL('**/admin/dashboard')
  // RF5: changed credentials hide the hint
  await page.evaluate(() => localStorage.setItem('demo:adminCredentials', JSON.stringify({ email: 'x@y.com', password: 'secret99' })))
  await page.evaluate(() => sessionStorage.clear()); await page.goto(BASE + '/admin/login')
  assert(await page.getByRole('button', { name: 'Fill in demo login' }).count() === 0, 'RF5 hint hidden')
  return 'PASS'
}
```

- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement.** **Step 4: Run** — Expected `'PASS'`; build + lint pass. **Step 5:** No commit.

---

### Task 5: Dashboard — checklist card, greeting, clickable shoots and payments, quick action

**Files:**
- Create: `src/components/admin/DemoTourCard.jsx`
- Modify: `src/pages/admin/AdminDashboard.jsx`
- Modify: `src/components/admin/DashboardWelcome.jsx`
- Modify: `src/index.css` (dashboard section)

**Interfaces:**
- Consumes: `demoTour` (Task 1); `BookingDetailModal({ id, onClose, onChanged })`; `PaymentDetailDrawer({ paymentId, onClose })`; `useToast`.
- Produces: `DemoTourCard()` — section `aria-label="Try the demo"`, heading **"Try the demo"**, progress text `"{n} of 5 done"`, button **"Hide"**; rows in `STEPS` order with labels and links:

  | step | label | link |
  |---|---|---|
  | accept | Accept a booking request | `/admin/bookings?status=pending` |
  | payment | Record a payment | `/admin/bookings?status=confirmed` |
  | block | Block a day or a slot | `/admin/calendar` |
  | upload | Upload a photo | `/admin/portfolio` |
  | theme | Try dark mode | no link; text "Use the moon button in the top bar" |

  Done rows show a check and are visually muted; when all 5 are done the card reads **"All done — that's the tour."**. Renders nothing when `hidden`.
- Dashboard: card sits after the stat cards; quick actions gain **"Record a payment"** → `/admin/bookings?status=confirmed`; each shoot card is a `<button>` opening `BookingDetailModal`; each recent-payment row is a `<button>` opening `PaymentDetailDrawer`; toast host for `onChanged`.
- `DashboardWelcome`: title = `studioProfile.getProfile().name`, refreshed on `studioProfile.CHANGED_EVENT_NAME`; today's shoot count read via `useDemoData`.

- [ ] **Step 1: Write the failing check**

```js
async (page) => {
  /* helper */
  await fresh(page)
  const card = page.getByRole('region', { name: 'Try the demo' })
  assert((await card.innerText()).includes('0 of 5 done'), 'card shows')
  await page.evaluate(() => import('/src/services/studioProfileService.js').then((s) => s.updateProfile({ name: 'Lens & Light' })))
  assert(await page.locator('.dashboard-welcome-title').innerText() === 'Lens & Light', 'greeting follows name')
  const shoot = page.locator('.shoot-card button, button.shoot-card').first()
  if (await shoot.count()) { await shoot.click(); assert(await page.locator('dialog[open]').isVisible(), 'shoot opens'); await page.keyboard.press('Escape') }
  await page.locator('.dash-payment-row button, button.dash-payment-row').first().click()
  assert(await page.getByRole('button', { name: 'Refund', exact: true }).isVisible(), 'payment opens')
  await page.keyboard.press('Escape')
  assert(await page.getByRole('link', { name: 'Record a payment' }).count() >= 1, 'quick action')
  await card.getByRole('button', { name: 'Hide' }).click()
  assert(await page.getByRole('region', { name: 'Try the demo' }).count() === 0, 'hides')
  await page.reload()
  assert(await page.getByRole('region', { name: 'Try the demo' }).count() === 0, 'stays hidden')
  return 'PASS'
}
```

RF2 (same run, before hiding): open a confirmed booking with a balance from a shoot card (or via `/admin/dashboard` + modal), record a payment, close the modal, and assert the "Outstanding balances" stat changed without a reload.

- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement.** **Step 4: Run** — Expected `'PASS'`; build + lint pass. **Step 5:** No commit.

---

### Task 6: Layout, calendar, portfolio, settings — remaining ticks and quick fixes

**Files:**
- Modify: `src/components/admin/AdminLayout.jsx` (Notifications nav item + badge; theme tick)
- Modify: `src/components/ThemeToggle.jsx` (optional `onToggle` prop, called after `toggleTheme`)
- Modify: `src/pages/admin/AdminCalendar.jsx` (Today button; block ticks)
- Modify: `src/pages/admin/AdminPortfolio.jsx` (upload tick)
- Modify: `src/pages/admin/AdminSettings.jsx` (show checklist again; reset tour)
- Modify: `src/index.css` (nav badge, Today button)

**Interfaces:**
- Consumes: `demoTour.markDone`, `demoTour.setHidden(false)`, `demoTour.reset()`.
- Produces:
  - Sidebar: **Notifications** under Overview (`/admin/notifications`, bell icon), with a badge showing the unread count when > 0 (`aria-label` on the link: `"Notifications, {n} unread"`).
  - `ThemeToggle({ className, onToggle })`; admin passes `onToggle={() => demoTour.markDone('theme')}`; the public header is unchanged.
  - Calendar: one **"Today"** button in `.admin-calendar-controls` that sets `monthView` to the current month, `weekStart` to this week's Sunday, and `selectedDate` to today (covers both views; ruling against the spec's "two buttons": one control is simpler and does both). `handleBlockDay` and blocking a slot call `markDone('block')`.
  - Portfolio: `handleFiles` calls `markDone('upload')` when `uploaded > 0`.
  - Settings → Demo data: button **"Show the demo checklist again"** (calls `setHidden(false)`, toast "The checklist is back on the Dashboard."); `handleReset` also calls `demoTour.reset()`.

- [ ] **Step 1: Write the failing check**

```js
async (page) => {
  /* helper */
  await fresh(page)
  assert(await page.locator('.admin-sidebar-nav a[href="/admin/notifications"]').count() === 1, 'nav link')
  await page.locator('.admin-theme-toggle').click()
  await page.goto(BASE + '/admin/calendar')
  await page.locator('.month-calendar-nav[aria-label="Next month"]').click()
  await page.getByRole('button', { name: 'Today' }).click()
  const todayLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  assert(await page.locator('.admin-day-panel-header h2').innerText() === todayLabel, 'today selected')
  const tour = await page.evaluate(() => JSON.parse(localStorage.getItem('demo:tour')))
  assert(tour.done.theme, 'theme tick')
  await page.locator('.admin-theme-toggle').click() // back to light
  await page.evaluate(() => import('/src/services/demoTour.js').then((t) => t.setHidden(true)))
  await page.goto(BASE + '/admin/settings')
  await page.getByRole('button', { name: 'Show the demo checklist again' }).click()
  await page.goto(BASE + '/admin/dashboard')
  assert(await page.getByRole('region', { name: 'Try the demo' }).count() === 1, 'back again')
  return 'PASS'
}
```

Also in the run: block a future slot in the Calendar day panel → `tour.done.block`; upload a small JPEG via `page.setInputFiles('.portfolio-file-input[aria-label="Upload photos"]', …)` built from a canvas `toBlob` buffer → `tour.done.upload`; Settings → Reset demo data → after reload `localStorage.getItem('demo:tour') === null` and the card shows `0 of 5 done`.

- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement.** **Step 4: Run** — Expected `'PASS'`; build + lint pass. **Step 5:** No commit.

---

### Task 7: Full walkthrough — phone, dark mode, console

**Files:** none new (fixes only, if the walkthrough finds problems).

- [ ] **Step 1: Run** the whole story (Tasks 2–6 checks in sequence) in a fresh context at **390×844** (`isMobile`, `hasTouch`) with dark mode set (`localStorage['perry:theme']='dark'` before load), collecting `console` errors and `pageerror`s.
  Expected: every check `'PASS'`; zero console errors; no horizontal scroll on Dashboard, Bookings, booking modal (payment form), payment drawer (refund), Login (`document.documentElement.scrollWidth <= innerWidth`).
- [ ] **Step 2: Screenshot** the dashboard card, the payment form and the refund confirm in light and dark at desktop width, and check contrast of new text against its background by eye against the existing admin text.
- [ ] **Step 3:** `npm run build` and `npm run lint` — Expected: success, 0 errors.
- [ ] **Step 4:** No commit. Report to the owner with what changed and what to try.
