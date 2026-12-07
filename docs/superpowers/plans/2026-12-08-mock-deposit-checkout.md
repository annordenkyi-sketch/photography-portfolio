# Mock Deposit Checkout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a four-step mock deposit checkout to the public booking pop-up and make every admin page reflect it through the existing services.

**Architecture:** Service layer first (deposit constant, derived payment state, slot rule, `initiateDeposit` → `mockGateway.charge`, references, notifications), then the pop-up steps as components under `src/components/booking/`, then the admin surfaces. All data in the existing localStorage services, so "Reset demo data" clears it.

**Tech Stack:** React 19, Vite, plain CSS tokens.

**Spec:** `docs/superpowers/specs/2026-12-08-mock-deposit-checkout-design.md`

## Global Constraints

- No real charge, no backend, no new dependencies. Never store or log card details (state cleared after the mock finishes; not in localStorage, console, Netlify email, or payment records — no card digits at all).
- `DEPOSIT_PERCENT = 30` in `src/data/packages.js`, used everywhere.
- Amounts via `formatCedis` ("GH₵ 1,500"). Ghana phone: `+233` + 9 digits (also accept `0XXXXXXXXX`).
- Test outcomes: card `4084 0840 8408 4081` success, `4000 0000 0000 0002` declined, other Luhn-valid succeed; MoMo `024 000 0000` (= +233240000000) times out, other valid numbers approve. MoMo wait 3.5 s, card 2 s.
- Light/dark tokens, phones full-height sheet, 44 px tap targets, 16 px inputs, focus kept in the dialog, Escape closes (blocked while processing), `prefers-reduced-motion` = fades only. Step transitions ≈0.3 s transform/opacity.
- No git commit/push/branch/tag until the owner says so.

## Review Focus

1. Double submit — double-clicking Pay or pressing Enter twice must create exactly one payment and one PS reference.
2. Visitor closes after Continue, reopens and books the same slot — the slot is held by their pending booking; the picker must not offer it again.
3. Back → change date → Continue — the same booking moves; the old slot frees; no duplicate booking, email or "New booking" notification.
4. Retry after a failure — Failed record kept, success record added, totals count only the success, and the PS sequence isn't consumed by failures.
5. Reject with "Refund" ticked on an online-paid booking — deposit refunded, slot freed, totals drop; unticked keeps the money.

Each is pinned by a check in the owning task (RF1–RF5).

---

### Task 1: Services

**Files:** Modify `src/data/packages.js`, `src/services/paymentsService.js`, `src/services/slotsService.js`, `src/services/notificationsService.js`; Create `src/services/mockGateway.js`. Test: `.superpowers/sdd/2026-12-08-mock-deposit-checkout/check-services.js`.

**Produces:**
- `packages.js`: `export const DEPOSIT_PERCENT = 30`; each package's `depositPercent` = `DEPOSIT_PERCENT`; `export function depositFor(amount) -> number` (rounded whole cedi).
- `paymentsService`:
  - `isActive(payment) -> boolean` (status `paid` | `deposit_paid`).
  - `getBookingPaymentState(bookingId) -> 'unpaid' | 'deposit_paid' | 'paid'` (derived).
  - `nextReference(date = new Date()) -> 'PS-YYYY-NNNN'` (1 + max existing PS number for that year).
  - `initiateDeposit(booking, method) -> Promise<{ ok: true, payment } | { ok: false, payment, reason }>` — writes Paid (`status 'deposit_paid'`, `type 'deposit'`, `source 'online'`, `reference`, `method`, `network`) or Failed (`status 'failed'`, no reference) record; on success adds `payment_received` "Deposit of GH₵ X received from {name}"; on failure `payment_failed` "Payment failed for {name}". Guarded: a second call while one is in flight for the same booking returns the first promise (RF1).
  - `refundBookingPayments(bookingId, reason) -> number` (refunds every active payment; returns total refunded).
  - `getOwedBookings()` / `getOutstandingTotal()` include `pending` bookings with an active payment.
- `mockGateway.charge({ amount, method }) -> Promise<{ ok, providerRef?, reason? }>` with the Paystack comment; reasons `'declined'` | `'timeout'`; `validateCard(fields) -> errors{}`, `normaliseGhanaPhone(text) -> '+233XXXXXXXXX' | null`.
- `slotsService.getDaySlotStatuses`: pending + active payment ⇒ `booked`; `findClashes` treats it as confirmed.
- `notificationsService.add`: ids `notif_<time>_<random>`; payments `pay_<time>_<random>` for new records.

- [ ] Step 1: check-services.js — asserts: DEPOSIT_PERCENT 30 & package depositPercent 30; card declined/timeout/success outcomes (via initiateDeposit on a fresh pending booking); Failed record has no reference; success → `PS-<year>-0001` then a second success → `-0002` (failure in between doesn't consume, RF4); state derived `deposit_paid`; slot becomes `booked`; RF1 two parallel `initiateDeposit` calls → one payment; refundBookingPayments → state `unpaid`, slot back to `pending`; notifications texts; outstanding includes the pending deposit-paid booking; normaliseGhanaPhone('024 123 4567') = '+233241234567', ('12345') = null.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS; build + lint. Step 5: no commit.

### Task 2: Booking pop-up steps

**Files:** Modify `src/components/BookingModal.jsx`, `src/index.css`; Create `src/components/booking/StepIndicator.jsx`, `DepositReview.jsx`, `MockCheckout.jsx`, `BookingSuccess.jsx`, `receipt.js` (builds the printable receipt HTML). Test: `check-popup.js`.

**Consumes:** Task 1 functions. **Produces (selectors):** `.bkx-steps` with 4 steps and `aria-current="step"`; Continue button "Continue"; review `.bkx-review` showing total, "Deposit (30%)", "Balance on the shoot day", buttons "Pay deposit GH₵ X", "Pay later", "Back"; checkout `.bkx-checkout` with `.bkx-demo-badge` "Demo mode: no real money is charged", tabs "Mobile Money" / "Card" (`role=tablist`), MoMo network radios + `#bkx-momo-phone`, card `#bkx-card-number`, `#bkx-card-expiry`, `#bkx-card-cvv`, `#bkx-card-name`; processing `.bkx-processing` (spinner, `aria-live`); error `.bkx-error` with "Try again" / "Pay later"; success `.bkx-success` with reference, "Amount paid", "Balance due", "Download receipt", "Back to site".

- [ ] Step 1: check-popup.js — Packages → Book → fill details → Continue: booking saved pending/unpaid + "New booking" notification; Back → change slot → Continue: same id, old slot freed, still one booking & one notification (RF3); Pay later path → success "unpaid" form, booking Unpaid; card declined → Failed + error → Try again with success card → success screen PS ref, amounts right; MoMo timeout → error; MoMo success; RF1 double-click Pay → one payment; close mid-flow after Continue → booking kept pending; Escape blocked while processing; RF2 reopen → held slot not offered; no card number in localStorage / console; receipt opens new tab with the reference; 390 px no overflow, inputs 16 px.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: PASS; light/dark/phone/reduced-motion screenshots; build + lint. Step 5: no commit.

### Task 3: Admin surfaces

**Files:** Modify `src/components/admin/StatusBadge.jsx`, `NotificationIcon.jsx`, `NotificationToastHost.jsx`, `BookingDetailModal.jsx`, `src/pages/admin/AdminPayments.jsx`, `AdminBookings.jsx`, `AdminDashboard.jsx`, `AdminNotifications.jsx` (payments filter includes `payment_failed`), `src/index.css`. Test: `check-admin.js`.

**Produces:** `PaymentStatusBadge` label `failed` → "Failed"; `PaymentStateBadge({ state })` (Unpaid / Deposit paid / Paid) used in Bookings list + booking window; Payments: status filter "Failed", method cell "MoMo · MTN" etc., new online rows `.is-new` highlight once (seen ids under `demo:paymentsSeen`); booking window Reject/Cancel: checkbox `#refund-deposit` "Refund the GH₵ X deposit" (checked by default, only with active payments) → `refundBookingPayments`; Dashboard stats: Pending bookings, Revenue this month, Deposits this month ("of revenue"), Outstanding balances; notification type `payment_failed` icon + "Payment failed" label.

- [ ] Step 1: check-admin.js — after an online deposit (via services): Payments shows the row highlighted once then not on reload; Failed filter lists failed only; Bookings shows "Deposit paid" pill; Calendar day shows the slot Booked; Dashboard four cards with Deposits ≤ Revenue; RF5 Reject with refund ticked → payment refunded, slot freed, outstanding drops; untick keeps payment active; notifications page shows "Payment failed" item; Reset demo data clears new records and seen ids.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: PASS + full earlier suite; build + lint. Step 5: no commit.

### Task 4: Whole-flow walkthrough

- [ ] Run check-services, check-popup, check-admin, the earlier admin suite (dark desktop + phone), check-payments, check-rp; reduced-motion run of the pop-up; screenshots; build + lint. Report files changed and the demo script (success and failed paths).
