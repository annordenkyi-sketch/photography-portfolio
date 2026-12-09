# Deposit receipt as a payment slip — design (short)

Date: 2026-12-09 · Size: small change · File: `src/components/booking/receipt.js`

## Intent
The receipt opens in a new tab after a client pays a deposit, mostly on a
phone. It should look like the MoMo/Paystack receipts clients already know,
fit one phone screen (easy to screenshot for WhatsApp), and still print
cleanly. It also shows photographers in the demo that the flow is polished.

## Approaches
- A · Invoice (built, not pushed): complete, but long on a phone.
- B · Editorial keepsake: on-brand, but less like a receipt.
- **C · Payment slip — owner's choice.**

## Design
- Page: warm grey background (#efebe4), slip centred, max ~420 px wide.
- Top (soft paper tint): green tick, "Deposit paid", amount large,
  reference pill (PS-YYYY-NNNN), "date, time · method".
- Dashed tear line with half-circle notches.
- Rows: Client, Package, Shoot date, Time, Location, Package total,
  Deposit paid; then a highlighted "Balance on shoot day GH₵ X" box.
- Studio block: name, phone, email; the deposit refund policy in small text.
- Under the slip (not part of it): "Print or save as PDF" button, and the
  "Demo receipt — no real money was charged" note.
- Print (my call): A4, no background or shadow, button hidden, slip widened
  to the page with the detail rows in two columns so it doesn't print as a
  thin strip; colours kept.
- Phone: no sideways scroll, 44 px button; reduced motion: no animation.

## Non-goals
No change to what's on the success screen, the admin receipt, or the data.
