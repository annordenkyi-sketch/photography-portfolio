# Payment Panel "Receipt" Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the payment panel's v1 layout with the calm "Receipt" layout the owner picked (mockup A).

**Architecture:** Only the render of `PaymentDetailDrawer` and its `pd-` CSS change. Data reads, scroll lock, Escape, orphan-close, refund form, focus handling and the v1 badge-colour fix stay. `shownId` state and the history list go (no history in A).

**Tech Stack:** React 19, plain CSS tokens.

**Spec:** `docs/superpowers/specs/2026-12-07-payment-panel-receipt-design.md`

## Global Constraints

- No new dependencies; existing tokens; light + dark; 390 px without sideways scroll; 44 px tap targets on touch.
- No git commit/push until the owner says so.
- Balances via `paymentsService.getBookingPaid` / `getBookingBalance`.

## Review Focus

1. Refunded payment — badge "Refunded", rows "Refunded" + "Reason", no Refund button, Balance reflects the refund.
2. Payment with no booking — amount block + Method/Reference rows only; no balance sum, no Open booking.
3. No note — no Note row.
4. Booking with a balance owed — Balance shows "GH₵ X still owed" in the owed colour.
5. Long client/package/location at 390 px — values wrap; no sideways scroll.

---

### Task 1: Receipt layout

**Files:**
- Modify: `src/components/admin/PaymentDetailDrawer.jsx`
- Modify: `src/index.css` (replace the `pd-` block)
- Test: `.superpowers/sdd/2026-12-07-payment-panel-receipt/check-receipt.js`

**Interfaces (selectors the check relies on):**
- `.pr-amount` (big centred amount, `id="pdd-title"`), `.pr-amount-block .status-badge`, `.pr-received` text starting "Received ".
- `.pr-details` `<dl>` with `<dt>` labels exactly: `Client`, `Booking`, `Method`, `Reference`, `Note` (only when present), `Refunded`, `Reason` (only when refunded).
- `.pr-sum` `<dl>` with `Booking total`, `Paid so far`, `Balance`; balance value text `GH₵ 0 · Cleared` or `GH₵ X still owed`, class `pr-cleared` / `pr-owed`.
- `.pr-open-booking` link → `/admin/bookings?open=<id>`.
- Footer: `.pd-refund-link` (Refund, hidden when refunded) + View receipt. No `.pd-client`, `.pd-history`, `[role=progressbar]`, `.pd-note`, `.pd-refund-notice`.

- [ ] **Step 1: Write the failing check** covering: labels in order for a payment with a note; no removed elements; RF1 refund → "Refunded"/"Reason" rows + no Refund button; RF2 orphan payment → no `.pr-sum`, no `.pr-open-booking`; RF3 payment without note → no Note row; RF4 owed booking → "still owed" + `.pr-owed`; RF5 long text at 390 px → no sideways scroll; Open booking navigates and opens that booking.
- [ ] **Step 2: Run** — Expected: FAIL (`.pr-amount` missing).
- [ ] **Step 3: Implement** the render and CSS per the spec.
- [ ] **Step 4: Run** the check → PASS; re-run `check-fix.js` (badge colour + focus parts; drop its history-badge part, ledger ruling), admin suite (`task7-desktop-dark.js`, `task7-phone.js`); screenshots light/dark/390; build + lint.
- [ ] **Step 5:** No commit.
