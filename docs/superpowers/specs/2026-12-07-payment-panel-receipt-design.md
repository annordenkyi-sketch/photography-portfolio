# Payment side panel — "Receipt" layout (v2) — short design

Date: 2026-12-07 · Status: awaiting approval · Size: small change
Replaces the layout in `2026-12-06-payment-panel-redesign-design.md`.

## Why

The owner found the v1 panel messy ("everything feels wrong"). My reading of
why: about six different visual treatments (quote bar, bordered card,
progress bar, tinted list, uppercase headings, badges), no clear lead, and
the same money shown three times. Shown three directions in the browser, the
owner picked **A · Receipt**.

## Approaches (shown as mockups)

| | | Trade-off |
|---|---|---|
| **A · Receipt (chosen)** | Centred amount, plain label–value rows, balance as a short sum | Calmest, one style; doesn't list the client's other payments |
| B · Summary + timeline | Tiles + payment timeline | Tells the money story, but more elements |
| C · Booking's payments list | Booking total + rows, clicked one expanded | Shortest, but the panel is about the booking, not the payment |

## Design (as in mockup A)

```
Payment                                        ×
──────────────────────────────────────────────
                GH₵ 3,000
                  [PAID]
        Received Sat 5 Dec 2026, 11:05
──────────────────────────────────────────────
Client       Ama Owusu
Booking      Wedding standard · Thu 10 Dec
Method       MoMo
Reference    pay_004
Note         Balance, via MTN MoMo.
──────────────────────────────────────────────
Booking total                       GH₵ 6,000
Paid so far                         GH₵ 6,000
Balance                     GH₵ 0 · Cleared
Open booking →
──────────────────────────────────────────────
Refund                          [View receipt]
```

- **Top bar:** "Payment" and ×.
- **Amount block, centred:** amount large, status badge under it, then
  "Received {weekday d Mon yyyy, hh:mm}".
- **Details rows** (one label–value list, labels muted, fixed label column):
  Client, Booking (package · shoot date), Method, Reference, Note (only if
  there is one). Phone/WhatsApp are not repeated here — they live on the
  booking (Open booking).
- **Balance sum:** Booking total, Paid so far, then **Balance** in bold —
  green "GH₵ 0 · Cleared" or red "GH₵ X still owed". Amounts right-aligned,
  tabular figures. Then "Open booking →" (to `/admin/bookings?open=<id>`).
- **Refunded payment:** badge "Refunded"; a row "Refunded" (date) and
  "Reason" added to the details list, in the same row style (no coloured box).
- **No booking found:** only the amount block and the details that exist.
- **Footer:** quiet red "Refund" text on the left (hidden once refunded),
  "View receipt" as the main button; refund form, focus handling and the
  badge colours from v1 stay.
- **Dropped from v1:** client card, progress bar, quote-bar note, refund
  notice box, payment history list. (The client's other payments stay on
  the Payments page and in the booking window.)
- Light/dark tokens, phone bottom sheet, 44 px tap targets on touch,
  rows wrap at 390 px.

## Calls I made (owner can overrule)

- Payment history list removed (A doesn't have it); "Paid so far" covers the
  booking's total.
- Phone and WhatsApp not shown here (one click away via Open booking).
- Refund reason/date shown as normal rows, not a red box, to keep one style.
