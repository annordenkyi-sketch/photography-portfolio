# Mock deposit checkout in the booking pop-up — design

Date: 2026-12-08 · Status: awaiting approval (builder check done) · Size: project

## Intent and why

The site is a demo shown to photographers. Today the public "Book package"
pop-up only emails a request (Netlify Forms) and stores nothing, so the demo
can't show money moving. The owner wants the full loop on screen: a visitor
books, pays a deposit by Mobile Money or card (or chooses "Pay later"), gets
a receipt, and the admin — Payments, Bookings, Calendar/slots,
Notifications, Dashboard — updates on its own. **Nothing real is charged;
no backend.** It must be built so a real Paystack call can replace the mock
later without touching the screens.

## Goals

1. Four steps inside the existing pop-up, with a progress indicator:
   **Details → Review & deposit → Checkout → Success**.
2. Mock checkout: MoMo (network, +233 number, "approve on your phone",
   3–4 s wait) and Card (number, expiry, CVV, name; format checks only),
   with a "Demo mode: no real money is charged" badge, test-card hints, and
   a way to force failure (declined card, MoMo timeout) → clear error with
   "Try again" or "Pay later".
3. Success: reference (e.g. `PS-2026-0001`), amount paid, balance due,
   booking summary, "Download receipt", "Back to site".
4. Admin reflects it automatically, through the existing services and
   localStorage, and "Reset demo data" clears it.
5. One function, `paymentsService.initiateDeposit(booking, method)`, holds
   all mock payment logic, with a comment where the real Paystack call goes.

## Non-goals

- No real payments, no backend, no Paystack/Hubtel SDK, no new dependencies.
- No change to the booking form's fields, the slot logic's rules, or other
  pages beyond the deposit wording (below).
- Admin "Record payment" and the payment panel's refund flow stay as they
  are (the only admin-flow addition is the refund choice on Reject/Cancel,
  below).

## Anti-goals

- Storing or logging card details anywhere (state, localStorage, console,
  Netlify email). Discard them as soon as the mock payment finishes.
- Paying twice (double click, or a retry after success).
- Two bookings on the same slot.
- A visitor who closes mid-payment losing their booking, or a "paid" record
  without a booking.

## Constraints

- React 19 + Vite, plain CSS with the existing tokens (Aptos/`--font-sans`,
  `--color-*`), light and dark theme, `prefers-reduced-motion` respected.
- Phones: full-height sheet, 44 px tap targets, 16 px input text.
- Keyboard: focus stays in the dialog, Escape closes (with the recovery
  rule below), every input labelled.
- Amounts as `GH₵ 1,500` via the existing `formatCedis`.
- Data is per browser (localStorage): the admin sees bookings made **in the
  same browser**. For the demo, book and open /admin in the same browser.
- Git: no commit, push, branch or tag until the owner says so.

## Approaches (owner asked me to choose)

| | | Trade-off |
|---|---|---|
| A. Grow `BookingModal.jsx` | All steps in the existing 540-line file | Fastest start; hard to change; Paystack swap touches screens |
| **B. Pop-up as the frame, steps as components, payment logic behind one service function (chosen)** | `BookingModal` keeps details + slot picker + step indicator; new step components; `mockGateway` behind `paymentsService.initiateDeposit` | Clean boundaries, easy Paystack swap; a few more files |
| C. Separate checkout page | `/checkout` route | Leaves the pop-up (against the request); breaks the flow |

**Deposit percentage (owner asked me to choose): 30 % everywhere**, from one
constant `DEPOSIT_PERCENT = 30` in `src/data/packages.js`. Each package's
`depositPercent` reads it, so the Packages page, the pop-up and the admin's
Record payment suggestion all agree. Existing sample payments keep their
historical amounts.

## Design

### Flow and data timing

1. **Details** (current form, unchanged fields and validation). Button:
   "Continue". On Continue:
   - Re-check the chosen slot is still free (`slotsService.getAvailableRuns`).
     If it's gone, show an error on the date step and stay.
   - **Save the booking** via `bookingsService.add` with status `pending`,
     `paymentStatus: 'unpaid'`, `source: 'online'`, total = package amount,
     slotIds, date, time, location, contact, notes.
   - Add notification **"New booking from {name}"** (`new_booking`).
   - Send the existing Netlify email as today (its failure no longer blocks
     the flow; the booking is already saved).
   From here the slot shows **Pending** everywhere, so nobody else can pick
   it.
2. **Review & deposit**: package, date and time, total, deposit
   (`DEPOSIT_PERCENT` of the total, rounded to a whole cedi), balance due on
   the shoot day, cancellation note ("Deposits are refundable up to 14 days
   before the shoot; after that they hold the date." — placeholder copy,
   owner can change). Buttons: **Pay deposit GH₵ X** and **Pay later**.
   - Pay later → Success screen in its "Booking received, unpaid" form
     (no reference, no receipt), booking stays `pending` / `unpaid`.
3. **Checkout** (mock sheet): tabs **Mobile Money** | **Card**, demo badge.
   - MoMo: network (MTN MoMo, Telecel Cash, AirtelTigo Money), phone in
     Ghana format (+233 followed by 9 digits; also accepts 0XXXXXXXXX and
     normalises). Pay → "Approve the prompt on your phone" with a spinner,
     3.5 s. **Test numbers** shown in a hint: any valid number approves;
     `024 000 0000` times out.
   - Card: number (spaces allowed, 16 digits, Luhn check), expiry MM/YY not
     in the past, CVV 3 digits, name required. **Test cards** hint:
     `4084 0840 8408 4081` = success, `4000 0000 0000 0002` = declined; any
     other valid number succeeds. 2 s processing.
   - While processing: every button disabled, Escape/× ignored with a short
     "Payment in progress" note (so nothing is paid twice or abandoned
     half-way).
   - Failure → error panel ("Card declined" / "No response from your phone —
     the request timed out") with **Try again** (back to the same tab, card
     fields cleared) and **Pay later**.
4. **Success**: animated checkmark, reference `PS-{year}-{0001}` (sequential
   per year over all online deposits), amount paid, balance due, booking
   summary, **Download receipt** (opens a printable receipt page in a new
   tab from a generated HTML document; print or save as PDF from there) and
   **Back to site** (closes the pop-up).

### Going back (builder-check call)

- From **Review & deposit** the visitor can go **Back** to Details. Editing
  and pressing Continue again **updates the same booking** (the pop-up keeps
  its id): the slot is re-checked with the booking's own slots counted as
  free, the held slot moves if the date/time changed, and the Netlify email
  and "New booking" notification are **not** sent again.
- No Back from Checkout once a payment is processing, and none from
  Success (the booking is paid).

### Closing mid-flow (recovery)

- Before Continue: nothing saved (as today).
- After Continue, any close (×, Escape, backdrop) outside processing: the
  booking stays saved as Pending / Unpaid. No payment record.
- During processing: closing is blocked until the mock finishes.

### `paymentsService.initiateDeposit(booking, method)` (the swap point)

- `method` = `{ type: 'momo', network, phone }` or
  `{ type: 'card', number, expiry, cvv, name }`.
- Returns a Promise of `{ ok: true, payment }` or `{ ok: false, payment,
  reason }`. It always writes a payment record (Paid or Failed), and on
  success updates the booking and adds the notifications below.
- Delegates the "talk to the provider" part to `src/services/mockGateway.js`
  (`charge({ amount, method }) → { ok, providerRef, reason }`), with a
  comment: *replace this call with Paystack (initialize transaction /
  charge, then verify on your server) — the screens don't change.*
- Card details are used only inside `mockGateway.charge` (to pick the test
  outcome) and never stored: the payment keeps `method: 'card'` and the
  last 4 digits **only if the owner wants** — default: no digits at all.

### Records

- **Payment**: `{ id, reference, bookingId, amount, method: 'momo' | 'card',
  network (momo only), type: 'deposit', status: 'deposit_paid' | 'failed',
  date (ISO), source: 'online' }`. Failed attempts are recorded with the
  same reference series? **No** — failed attempts get their own id and no
  PS reference; only successful deposits take the next PS number.
- **Booking after a paid deposit**: stays `status: 'pending'` (owner still
  confirms). Its payment state is **worked out from its payments** (as the
  admin already does with `deriveBookingPaymentStatus`), not stored on the
  booking — so a later refund automatically turns it back to Unpaid. Admin
  shows it as "Pending · Deposit paid"; after Accept it's Confirmed as
  usual. *(Builder-check call: derived, not stored.)*
- **Slots**: a pending booking with at least one active (not refunded/failed)
  payment counts as **Booked** (not Pending) in `getDaySlotStatuses`; clash
  checks treat it like a confirmed booking. If its deposit is refunded it
  goes back to Pending.
- **Notifications**: `new_booking` "New booking from {name}",
  `payment_received` "Deposit of GH₵ X received from {name}",
  new type `payment_failed` "Payment failed for {name}" (icon + toast
  label). Ids get a random suffix so two in the same millisecond can't
  collide.

### Admin changes

- **Payments page**: shows the new rows (status badge "Deposit" or new
  "Failed"; method "MoMo · MTN" / "Card"); a status filter option
  "Failed"; rows created online and not yet seen get a brief highlight
  (≈2 s fade) the first time the page shows them (seen ids kept under a
  `demo:` key so Reset clears it). Failed payments never count toward
  totals.
- **Bookings**: list and booking window show a payment pill next to the
  status (Unpaid / Deposit paid / Paid); the window's payment summary
  already shows paid and balance.
- **Outstanding / Still owed**: include pending bookings whose deposit is
  paid (they owe the rest).
- **Dashboard**: stat cards become Pending bookings, Revenue this month,
  **Deposits this month**, Outstanding balances — all from the same
  services. *(Builder-check call:)* "Deposits this month" counts every
  `deposit_paid` payment received this month — sample ones and admin-recorded
  ones included, so the card isn't GH₵ 0 at the start of a demo — and is
  labelled as part of revenue ("of revenue") so the two cards don't read as
  separate money. Failed and refunded payments count in neither.
- **Reject / Cancel a booking with an active deposit (owner's choice: A)**:
  the Reject and Cancel forms in the booking window show a checkbox
  **"Refund the GH₵ X deposit"**, ticked by default (only when the booking
  has active deposit/paid payments; X = their total). On confirm, each
  active payment is marked refunded with the reason ("Booking rejected: …" /
  "Booking cancelled"), so the slot, Outstanding, revenue and deposit
  figures update. Unticked = the money is kept (e.g. a late cancellation).
- **Reset demo data**: already clears bookings, payments, notifications;
  the seen-ids key is a `demo:` key and is cleared too.

### Motion and look

- Steps slide and fade ~0.3 s (transform + opacity only), progress dots
  update; spinner while processing; drawn checkmark on success (the
  existing one). Reduced motion: fades only.
- Same pop-up look (existing `bk2-` styles, tokens), checkout as a sheet
  inside the pop-up body with a small demo badge.

## Left to the builder

- Exact component/file split under `src/components/booking/`.
- Copy wording beyond what's quoted here.
- Receipt page layout (reuse the admin receipt's look where sensible).
