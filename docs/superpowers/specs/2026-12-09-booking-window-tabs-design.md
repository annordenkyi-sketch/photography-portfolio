# Admin booking window: Details | Payments tabs — design (short)

Date: 2026-12-09 · Size: small change · File: `src/components/admin/BookingDetailModal.jsx` (+ admin CSS)

## Intent
After recording a payment the booking window looks cluttered: a large green
banner, WhatsApp wrapping under the phone number, mixed spacing, payment
rows with the date far left and everything else crammed right, and "Paid"
shown twice. The owner demos this window to photographers, so it has to look
calm and organised.

## Approaches
- A · Money first (ledger on top, details below): long window.
- B · Two columns (details left, payment card right): dense at 700 px.
- **C · Tabs: Details | Payments — owner's choice.** Short, tidy window.

## Design
- **Header (both tabs):** eyebrow, client name, status badge + payment badge
  (Unpaid / Deposit paid / Paid) — the only place payment state appears.
- **Tabs** under the header: **Details** and **Payments (n)**. Proper tabs:
  arrow keys move between them, the panel is labelled by its tab.
- **Which tab opens (my call):** Payments right after a payment is saved, and
  when the window is opened from the Payments page (Still owed "Open
  booking", payment panel "Open booking"). Details everywhere else
  (Bookings list, Calendar, Dashboard).
- **Details tab:** one list with the same spacing throughout —
  Shoot (date, time/slots, location, package), Client (phone with the
  WhatsApp button inline, email), Notes, and Rejection reason if any.
- **Payments tab:**
  - After saving: a slim "✓ GH₵ 1,500 cash recorded" line (replaces the big
    banner).
  - Totals row: Total · Paid · Balance (balance green at 0, amber if owed).
  - Payment table: Date | Method · Type (Deposit / Balance / Payment;
    Refunded and Failed shown in muted text) | Amount (right-aligned) |
    Receipt link. No coloured badge per row. Failed rows have no receipt.
  - Empty state: "No payments recorded yet."
- **Footer actions** (Accept, Record payment, Reschedule, Reject, Cancel)
  stay the same on both tabs.
- **Phones:** tabs full width; table rows wrap into two lines (date + amount,
  then method · type + receipt), no sideways scroll.
- Light/dark via existing admin tokens; no new animation.

## Non-goals
No change to what Record payment, refunds, reject/cancel or reschedule do,
or to the Payments page itself.
