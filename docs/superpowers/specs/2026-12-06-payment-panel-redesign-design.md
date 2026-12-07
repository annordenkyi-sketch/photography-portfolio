# Payment side panel redesign — short design

Date: 2026-12-06 · Status: awaiting approval · Size: small change

## Why

The admin is a demo shown to photographers. The payment panel
(`src/components/admin/PaymentDetailDrawer.jsx`, opened from Payments and the
Dashboard) is where a prospect sees what happened to money. The owner finds it
messy and unstructured: the reference and method appear twice, the booking is
a long label list with no way to open it, the balance (the most useful part)
sits below the fold, the history is hidden, and "Close" duplicates the ×.

## Goal

One clear top-to-bottom story a prospect reads in seconds:
**what came in → for which booking → where that booking stands → what else
this client paid**, with the actions at the bottom.

## Non-goals

- No new data or services; no change to how payments, refunds or receipts work.
- No change to the receipt itself or to the Payments page list.

## Anti-goals

- Hiding anything behind extra clicks (bad for a live walkthrough).
- A panel that takes over the page on a laptop or breaks on a phone.

## Approaches

| | | Trade-off |
|---|---|---|
| **A. Top-to-bottom story (chosen)** | Summary → client card → balance bar → history; actions in the footer | Everything visible with one scroll; clear priority |
| B. Tabs (Details / Client / History) | Less scrolling | Hides information behind clicks; slows a walkthrough |
| C. Wide two-column panel | More visible at once | Covers the page on laptops; collapses on phones anyway |

The owner asked me to choose the best structure; I chose **A**.

## Design

```
PAYMENT RECEIVED                              ×
GH₵ 800                                  [PAID]
Cash · Sat 6 Dec 2026, 09:05 · Ref pay_008
┃ Paid in full at the studio.

┌───────────────────────────────────────────┐
│ Adjoa Sarpong              Open booking → │
│ Portrait session · Sat 19 Dec 2026        │
│ Studio, East Legon                        │
│ +233 54 222 8899             [WhatsApp]   │
└───────────────────────────────────────────┘

BOOKING BALANCE                       Cleared
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
Total GH₵ 800 · Paid GH₵ 800 · Balance GH₵ 0

PAYMENTS FROM ADJOA SARPONG (2)
6 Dec   Cash   GH₵ 800   PAID   This payment
1 Nov   MoMo   GH₵ 400   REFUNDED
────────────────────────────────────────────
Refund                          [View receipt]
```

1. **Header.** Small label "Payment received" ("Refunded payment" when
   refunded). The amount large, the status badge beside it. One meta line:
   method · date and time · "Ref" + reference. The note (when there is one)
   as a quoted line under it. The separate Payment label list goes.
2. **Refund notice** (refunded payments only), right under the header: a
   red-tinted box with "Refunded on {date, time}" and the reason.
3. **Client card.** Client name and an **"Open booking →"** link that goes to
   `/admin/bookings?open=<bookingId>` (already supported). Package · shoot
   date; location; phone (tel link) and a WhatsApp link like the booking
   window's. Replaces the Booking label list.
4. **Booking balance.** A heading with a status on the right ("Cleared" in
   green, or "GH₵ X still owed" in red); a progress bar showing paid / total
   (role="progressbar" with values); then Total · Paid · Balance in one line.
   Uses the rounded `getBookingBalance` / `getBookingPaid`.
5. **History.** "Payments from {client} (n)". Each row: date, method, amount,
   badge. The payment being viewed is highlighted and tagged "This payment".
   Clicking another row switches the panel to that payment (the panel keeps
   the shown payment in its own state, starting from the one it was opened
   with).
6. **Footer.** Left: **Refund** as a quiet red text button (hidden when
   refunded). Right: **View receipt** as the main button. **Close is removed**
   (× , Escape and the backdrop still close it). The refund form keeps
   working as now (reason required).
7. **Light and dark mode** via the existing tokens; on phones it stays the
   bottom sheet, the client card and balance stack, and tap targets are 44 px.

## Constraints

Plain CSS with existing tokens; no new dependencies; respect
prefers-reduced-motion; no git commit or push until the owner says so.

## Verification

Browser checks (as for the admin demo work): every section renders; no
duplicated reference/method; Open booking opens that booking; history row
switches the panel; refund still works and shows the notice; no Close
button; light/dark and 390 px width with no sideways scroll; build and lint
pass.

## Calls I made (owner can overrule)

- Structure A over tabs or two columns.
- "Close" removed (× , Escape, backdrop remain).
- "Open booking" navigates to the Bookings page with that booking open,
  rather than stacking a second window over the panel.
- History rows switch the panel to that payment.
