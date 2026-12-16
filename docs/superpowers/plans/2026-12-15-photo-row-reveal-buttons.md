# Photo Row, Clip Reveal, Shared Button: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** add a looping photo row under the Portfolio wall, clip reveals on the Portfolio, and one shared arrow-reveal `<Button />` across the app.
**Architecture:** see the spec. Configuration lives in `portfolioShowcase.js`; Button styles are scoped by area.
**Tech Stack:** React 19, plain CSS, WAAPI, and Playwright checks through MCP.
**Spec:** `docs/superpowers/specs/2026-12-15-photo-row-reveal-buttons-design.md`

## Global Constraints
- No new dependencies, and no commits or pushes.
- Each button keeps its behaviour, links and handlers exactly.
- Motion uses transform, clip-path and opacity only. Reduced motion is respected everywhere.
- The wall's drag stays around 60fps on the phone benchmark (CPU ×4), within 10% of before.

## Review Focus
1. **Row with a single photo, or with only uploads:** the row still fills with no blank gaps, and no photo sits next to itself when that can be avoided. With one photo it repeats, which is unavoidable. *Check: the `row` group with a category of one photo.*
2. **Category switch while the row is mid-drift:** the row resets to the new set without errors or stale tiles. *Check: `row`, after switching.*
3. **Dragging the row on touch:** vertical page scrolling still works (`touch-action: pan-y`). *Check: the `row` group checks `touch-action`.*
4. **Buttons with `loading`:** a click while loading does nothing. *Check: the `button` group.*
5. **Buttons rendered as Links in the admin** keep their routes. *Check: the `button` group clicks a converted admin Link.*

### Task 1: PhotoRow, clip reveal, heading reveal
- [ ] Write `check-row.js` with these groups:
  - `row`: one row per category; height 280 on desktop and 200 on phones; boxes have fixed ratios; no identical neighbours; the track moves (drift), stops when paused or hovered, and never moves under reduced motion; the arrows move it; a click opens the lightbox at that photo; `touch-action: pan-y`; no console errors.
  - `reveal`: the row items, the wall's first-screen tiles and the heading each get a clip reveal once; switching category doesn't replay it.
  - `perf`: the drag benchmark stays within 10% of the baseline.
- [ ] Run it. Expected: fails because there is no `.pr-row`.
- [ ] Implement, then run it again. Expected: PASS.

### Task 2: Button
- [ ] Write `check-button.js`:
  - Every listed CTA is a `.ui-btn` with a label and an `aria-hidden` arrow.
  - Hovering moves the label and shows the arrow.
  - On touch the arrow shows at rest.
  - Reduced motion has no transition.
  - Disabled buttons have no reveal. Loading buttons show a spinner and ignore clicks.
  - Tap targets are at least 44px.
  - The previous flows still pass: check-popup, check-theme and check-footer.
- [ ] Run it. Expected: fails.
- [ ] Implement and sweep.
- [ ] Run it again. Expected: PASS.
