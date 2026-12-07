# Admin demo polish — design

Date: 2026-12-05 · Status: awaiting approval

## Why

The admin is a **demo shown to photographers** the studio hopes to sell the
site to. It is used two ways:

1. **Walked through live** by the owner, telling one story.
2. **Sent as a link** for the prospect to explore alone, with nobody there to
   explain dead ends.

Today the money side of that story has a hole: the admin shows payments and
balances, but there is no way to record or refund a payment
(`paymentsService.add` / `refund` exist; no screen calls them). A prospect
who thinks "the client just paid me on MoMo" finds no button, and the demo
feels fake. A few small things also read as unfinished (the greeting always
says "Perry", Notifications isn't in the sidebar, today's shoots can't be
clicked).

## Goals

- **The walkthrough story works end to end, every step polished:**
  a request comes in → accept it → record the deposit → view the receipt →
  the dashboard and the bell reflect it. A refund is possible from the payment.
- **A prospect alone can find their way:** they can log in without being told
  the password, and the dashboard suggests what to try, with links.
- **The visible rough edges are fixed** (list under "Quick fixes").

## Non-goals

- Editing a booking's details, sorting bookings by shoot date, bulk photo
  actions, an alt-text field, "view on site" links (option B; later if
  prospects ask).
- Sending real messages or emails. Nothing leaves the browser.
- Any change to the public site.
- New dependencies.

## Anti-goals (a failure even if it works)

- The checklist clutters the dashboard while the owner is presenting. It must
  be compact and dismissible, and stay dismissed.
- The demo breaks or shows stale numbers after "Reset demo data" or after a
  daily sample refresh.
- The record-payment flow lets impossible data in (zero or negative amounts,
  more than the balance, a future date).

## Approaches considered

| | Scope | Trade-off |
|---|---|---|
| **A. Story path + self-guide + quick fixes** (chosen) | Record payment, refund, receipt from the booking; login hint; dashboard checklist; quick fixes | Medium. Built around how the demo is actually used. |
| B. Everything found in the audit | A + booking editing, sorting, bulk photo actions, alt text, view-on-site | About twice the work; the extras are rarely touched in a 5–10 minute look. |
| C. Quick fixes only | Greeting, sidebar link, login hint, clickable shoots, WhatsApp, Today | Small, but the payment story still has no button. |

The owner picked **A**.

## Design

### 1. Record a payment (BookingDetailModal)

- New action **"Record payment"** in the booking modal's footer, shown when the
  booking is `confirmed` or `completed` **and** has a balance above zero.
  For a `pending` booking, no button (accept first).
- Opens an in-modal form view, the same pattern as Reject / Reschedule
  (`action === 'payment'`), with a Back button.
- Fields:
  - **Amount (GH₵)**, number. Prefilled: if nothing has been paid yet, the
    package deposit (`depositPercent` of the package `amount` in
    `src/data/packages.js`, rounded to a whole cedi, capped at the balance);
    otherwise the full balance. Must be > 0 and ≤ balance.
  - **Method**: MoMo (default), Card, Cash, Bank transfer — the existing
    `METHOD_LABEL` keys.
  - **Date paid**: defaults to today; cannot be in the future.
  - A one-line hint under the amount: "Balance GH₵ X · deposit GH₵ Y".
- On save:
  - `paymentsService.add({ bookingId, amount, method, date, status })` where
    `status` is `'paid'` if this payment clears the balance, else
    `'deposit_paid'`. `date` is the chosen day at the current time of day
    (ISO string), so it sorts sensibly with existing payments.
  - Adds a `payment_received` notification worded like the samples:
    "{Client} paid a GH₵ X deposit by MoMo" / "{Client} paid GH₵ X by MoMo"
    (targets the payment). The existing toast host and bell pick it up.
  - The modal **returns to the details view** (it does not close), so the
    prospect sees Paid and Balance update, and the new payment row.
  - Page toast: "Recorded GH₵ X from {Client}."
- Each row in the modal's payment list gets a **"Receipt"** link that opens
  the existing `PaymentReceiptModal` on top.
- The modal must re-read its data after a save (subscribe with
  `useDemoData`), not rely on the values read at first render.

### 2. Refund a payment (PaymentDetailDrawer)

- New **"Refund"** button in the drawer footer for payments that aren't
  already refunded.
- Clicking it shows an inline confirm area in the drawer: a required
  **reason** textarea, "Back" and a danger **"Refund GH₵ X"** button.
- On confirm: `paymentsService.refund(id, reason)`; the drawer re-reads and
  shows the Refunded badge, the reason and time (already rendered when
  present), and the booking's balance goes back up everywhere.
- The drawer currently reads its payment once (`useMemo` on the id); it must
  re-read on data changes.

### 3. Self-guide

**Login page**
- Under the form, a quiet note: "Demo login: demo@studio.com · demo1234" and
  a **"Fill in demo login"** text button that fills both fields (doesn't
  submit). Values come from `DEMO_ADMIN`.
- Shown only while the credentials haven't been changed in Settings (if they
  have, the demo values would be wrong).
- A **show/hide password** toggle button inside the password field
  (`aria-pressed`, label "Show password" / "Hide password").

**Dashboard "Try these" checklist**
- A compact card on the Dashboard, under the stat cards, titled
  "Try the demo", with a "Hide" button and a progress count ("2 of 5 done").
- Steps, each with a short link that takes you there:

  | Step | Link | Ticks when |
  |---|---|---|
  | Accept a booking request | Bookings, pending filter | a booking is accepted in the modal |
  | Record a payment | Bookings, confirmed filter | a payment is saved via the new form |
  | Block a day or a slot | Calendar | a day or slot is blocked |
  | Upload a photo | Portfolio | at least one upload succeeds |
  | Try dark mode | (toggle in the top bar) | the admin theme toggle is used |

- Ticks are stored in a small `demoTour` service under the key `demo:tour`
  (`{ done: { accept, payment, block, upload, theme }, hidden }`), written
  with `writeJSON` so the card updates live (`useDemoData`).
- When all five are done the card shows "All done — that's the tour." and
  stays until hidden.
- "Hide" sets `hidden`. **Settings → Demo data** gets a "Show the demo
  checklist again" button. **Reset demo data** also resets the tour.

### 4. Quick fixes

- **Greeting** (`DashboardWelcome`): the big name shows the studio name from
  Settings (`studioProfile.getProfile().name`), updating when it changes.
- **Sidebar**: add **Notifications** under Overview, with the unread count as a
  small badge (the count is already computed in `AdminLayout`).
- **Dashboard shoots clickable**: each card in Today / This week opens the
  booking in `BookingDetailModal` in place (button semantics, keyboard
  reachable). Recent payments rows open `PaymentDetailDrawer` in place.
- **Dashboard quick actions**: add "Record a payment" (→ Bookings, confirmed
  filter) next to the existing two.
- **WhatsApp**: in the booking modal's Contact section, a "WhatsApp" link next
  to the phone (`https://wa.me/<digits only>`, new tab, `rel="noopener"`).
- **Calendar "Today"**: a "Today" button in the month view's header and the
  week view's nav. It moves the view to the current month/week and selects
  today.

## Constraints

- React 19 + Vite, plain CSS with the existing theme tokens in
  `src/index.css`; every new piece works in light and dark mode and at phone
  width (44 px tap targets).
- Reuse the existing patterns: `AdminModal`, in-modal action views, `useToast`,
  `useConfirm`, `useDemoData`, `writeJSON`, `formatCedis`, `METHOD_LABEL`.
- Respect `prefers-reduced-motion` for anything animated (nothing new needs
  motion).
- No new dependencies. No git commit, push, branch or tag until the owner
  says so.

## Verification (no test runner in the project)

- `npm run build` and `npm run lint` pass.
- A scripted browser walkthrough (Playwright, already used in this project)
  at desktop and phone widths, light and dark:
  - Login hint fills the form; show-password toggles; login works.
  - Accept a pending request → record a deposit → balance and Paid update in
    the modal, a toast and a bell notification appear, the receipt opens.
  - Record the remaining balance → status "Paid", Record payment disappears.
  - Refund from the payment drawer → Refunded, the balance comes back.
  - Amount validation: 0, negative, above balance, future date are refused.
  - Checklist ticks for each step; Hide hides it; Settings brings it back;
    Reset demo data resets it.
  - Greeting follows a studio-name change; Notifications link and badge;
    dashboard shoots and payments open; WhatsApp link href; calendar Today.
  - No console errors.

## Left to the builder

- Exact copy and layout details within the existing admin look.
- Where the checklist sits on phone widths (it can stack under the stats).
- Whether the theme step is ticked from `ThemeToggle` via a prop or from the
  admin top bar wrapper.

## Calls I made (owner can overrule)

- Record payment lives on the **booking**, not on the Payments page (that
  page would need a booking picker; the story starts from a booking).
- No record-payment button on **pending** requests: accept first.
- The checklist is in, compact and dismissible (owner chose option A, which
  included it).
- The login hint hides itself once the credentials are changed.
- Verification is by build, lint and a browser walkthrough rather than
  adding a test framework (that would be a new dependency).
