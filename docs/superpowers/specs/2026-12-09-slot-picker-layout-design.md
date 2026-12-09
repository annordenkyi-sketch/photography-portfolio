# Booking pop-up: availability layout A — design (short)

Date: 2026-12-09 · Size: small change · Scope: booking pop-up date/time area
only (admin pages unchanged).

## Intent
Visitors must always see every date and time they can book, at a glance,
on a phone as well as desktop. The bug fixes (all states shown, scroll into
view, local dates, live refresh) are done; this is the layout on top.

## Approaches
- **A · Month calendar with dots + grouped times — owner's choice.**
- B · Swipeable 14-day strip: compact, but weddings months ahead need many swipes.
- C · Two steps (date, then time): roomy, but an extra tap and no side-by-side view.

## Design
- **Calendar (pop-up only):** each day shows a coloured dot instead of
  "4 free": green = open, amber = few left (half or fewer of its times
  free), grey = full. Off days and past days stay faded. A small legend
  under the calendar: Open · Few left · Full. Screen readers keep the
  spoken label ("Saturday 12 December, 2 times free"). The admin Calendar,
  which shares the component, keeps its current look.
- **Phones:** calendar cells get shorter (about 34 px tall, tap area kept by
  the full cell width) so the times sit right under the calendar.
- **Times:** under the calendar, "Sat 12 Dec" then groups **Morning**
  (starts before 12:00), **Afternoon** (12:00–16:59), **Evening** (17:00+);
  a group only shows if it has times. Chips wrap in a two-column grid on
  phones, no clipping. Greyed chips keep their labels (Booked / Pending /
  Unavailable / Passed). Full day: "Fully booked" + "Next available" button
  (as now). Full-day packages keep the single "Full day" message.
- **Edge cases (my calls, can change):**
  - Minimum notice: **24 hours** for public bookings — times starting
    sooner show greyed **"Too soon"**. Admin pickers have no notice limit
    (owner can book a walk-in). Stored as `minNoticeHours` in slot settings.
  - Last bookable date: **12 months ahead**; the next-month arrow stops
    there and later dates are faded. Stored as `bookingWindowDays: 365`.
  - Multi-slot packages: start options stay as now (no change to slot rules,
    e.g. Event coverage 10:00–15:00 across the lunch break).
  - Double booking: unchanged (slot held on Continue, re-checked before
    saving, checked again on Accept).
- Motion: chips keep their short stagger; reduced motion = no movement.

## Non-goals
No change to admin pages, slot rules, prices, or the deposit/checkout steps.
