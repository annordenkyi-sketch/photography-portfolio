# Record Payment Form (rows layout) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the booking window's Record payment view into the label–value rows layout (mockup C).

**Architecture:** Only the `action === 'payment'` branch and the modal header of `BookingDetailModal` change, plus a `rp-` CSS block. Validation and saving (`paymentsService.recordPayment`, notification, saved note, receipt) are untouched.

**Tech Stack:** React 19, plain CSS tokens.

**Spec:** `docs/superpowers/specs/2026-12-07-record-payment-form-design.md`

## Global Constraints
- No new dependencies; tokens; light + dark; phones stack label above field; 16 px inputs; 44 px tap targets on touch.
- No commit/push until the owner says so.

## Review Focus
1. Method chips keyboard — arrow keys move the choice; Tab enters the group once.
2. "Use full balance" / "deposit" links set the amount and clear any error.
3. Header returns to the full booking header after Back or Save.
4. Opening from Payments → Still owed starts on the form with the compact header.
5. 390 px — no sideways scroll; labels stack.

---

### Task 1: Rows layout

**Files:** Modify `src/components/admin/BookingDetailModal.jsx`, `src/index.css`. Test: `.superpowers/sdd/2026-12-07-record-payment-form/check-rp.js`.

**Selectors the check relies on:** header `.rp-head` text "Record payment · {client}" (shown only on the form; `.admin-modal-eyebrow` and the status badge absent then); `.rp-rows` with labels `Amount`, `Method`, `Date paid`; `#pay-amount` inside `.rp-amount` with a visible "GH₵" prefix; hint `.rp-hint` containing "Owed GH₵" and a button "use full balance"; method `[role=radiogroup]` with four `[role=radio]` (MoMo, Card, Cash, Bank transfer), `aria-checked` on the chosen one; `#pay-day`; footer buttons "Back" and "Save payment"; no "Money you received from" sentence.

- [ ] Step 1: write `check-rp.js` covering the selectors above + RF1 (ArrowRight moves MoMo→Card), RF2 (type 10, click use full balance → amount = balance), RF3 (Back → eyebrow + badge back), RF4 (Payments → Still owed → compact header), RF5 (390 px no overflow, label above field), and saving still records the chosen method (Card) in storage.
- [ ] Step 2: run → FAIL (`.rp-head` missing).
- [ ] Step 3: implement.
- [ ] Step 4: run → PASS; rerun admin suite (`task7-desktop-dark.js`, `task7-phone.js`, `check-payments.js`); screenshots light/dark/390; build + lint.
- [ ] Step 5: no commit.
