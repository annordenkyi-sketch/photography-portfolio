# "Record payment" form — label–value rows (C) — short design

Date: 2026-12-07 · Status: awaiting approval · Size: small change

## Why
The owner found the Record payment form in the booking window messy. Shown
three mockups, they picked **C · Label–value rows** (same row style as the
payment panel).

## Approaches (shown as mockups)
| | | Trade-off |
|---|---|---|
| A · Big amount, quick picks | Centred amount, pick buttons, balance-after line | Most visual; more parts |
| B · Form + live summary | Fields + maths card | Familiar, more form-like |
| **C · Label–value rows (chosen)** | Labels left, inputs right, method chips | Compact, tidy; no balance preview |

## Design
```
Record payment · Kwame Asante                     ×
──────────────────────────────────────────────────
Amount      [ GH₵ 1,500            ]
            Owed GH₵ 1,500 · use full balance
Method      (MoMo) (Card) (Cash) (Bank transfer)
Date paid   [ 07/12/2026 ]
──────────────────────────────────────────────────
Back                                [Save payment]
```
- **Header (payment form only):** "Record payment · {client}" and ×. The
  booking number, status badge, divider and the explanation sentence are
  hidden while the form is open; they come back on Back.
- **Rows:** fixed label column (≈110 px), inputs on the right.
  - **Amount:** one input with a "GH₵" prefix inside the field, prefilled as
    today (deposit or balance). Hint under it: "Owed GH₵ X · use full
    balance" (the link fills the balance); when nothing is paid yet and a
    deposit applies, also "· deposit GH₵ Y".
  - **Method:** four chip buttons (MoMo, Card, Cash, Bank transfer) acting
    as one choice (radio group, keyboard arrows), MoMo selected by default.
  - **Date paid:** the date field, narrow, can't be in the future.
  - Errors show under the rows as now.
- **Footer:** "Back" as a quiet text button on the left, "Save payment" on
  the right.
- Light/dark tokens; on phones labels sit above their field; 16 px inputs;
  44 px tap targets on touch.
- Behaviour unchanged: same validation, notification, receipt, "stays open
  and shows Recorded…", and opening straight on the form from Payments →
  Still owed.

## Calls I made (owner can overrule)
- Keep the "use full balance" / "deposit" shortcuts as small links in the
  hint (C's mockup had the full-balance one).
- Hide the booking number and status badge while the form is open.
