# Contact hero: time-based open and close — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the scroll-scrubbed /contact hero transition with one
time-based open (1.2s) and a separate fast close (0.7s), with scroll used only
as a trigger.

**Architecture:** One state object `k` + one `render(k)` in Contact.jsx. Open
and close are GSAP timelines built from the current `k`, so either direction
can start at any time without a jump. The hero is one screen tall and the
page never scrolls. `ScrollTrigger.observe` turns wheel/swipe into
open/close.

**Tech Stack:** React 19, Vite 8, GSAP 3.15 (`gsap`, `gsap/ScrollTrigger`,
already installed). No test runner in the project: verification is done in
the browser with Playwright, against the dev server on port 5180.

**Spec:** `docs/superpowers/specs/2026-12-01-contact-hero-open-close-design.md`

## Global Constraints

- `OPEN_DURATION = 1.2`, `CLOSE_DURATION = 0.7` seconds; no linear eases.
- Reduced motion: 0.3s opacity fade both ways.
- Success auto-close after `SUCCESS_HOLD_MS = 1500`.
- Wheel/swipe lock after a gesture-triggered change: `GESTURE_LOCK_MS = 300`.
- Animate only transform, opacity, clip-path (visibility toggles allowed at
  the ends).
- No React `setState` between an animation's first and last frame.
- No new packages. No git commit/push/branch/tag (user rule).
- Keep: design, form fields, validation, contactService/Netlify routing,
  header, hero photo, no footer.

## Review Focus

1. Wheel inside the open form on a short screen → the form scrolls and stays
   open (Task 2, check 6).
2. Trackpad momentum right after a wheel-open → no flip back (Task 2,
   check 5).
3. Click spam on the lens during open/close → it turns around from the
   current frame each time with no snap (Task 2, check 4).
4. Resize while open → layout stays correct, the form stays open (Task 2,
   check 7).
5. Successful send, then Close clicked before 1.5s → a single close; the
   timer doesn't fire a second one (Task 3, check 2).

---

### Task 1: One-screen hero, no scroll track, no panel blur

**Files:**
- Modify: `src/index.css` (`.ct-track` / `.ct-cam` block ~9751–9766; panel
  blur ~10125–10131; `.ct-cam.is-clicking` animation-off rule ~9905)
- Modify: `src/pages/Contact.jsx` (the track `style` with
  `--ct-scroll-screens`)

- [ ] **Step 1:** Delete the `@media (min-width: 761px) and
  (prefers-reduced-motion: no-preference)` rule that sets the `.ct-track`
  height and the sticky `.ct-cam`. Remove `--ct-scroll-screens` from the JSX.
- [ ] **Step 2:** Delete `.ct-portal.is-open .ct-panel { backdrop-filter … }`
  and its comment.
- [ ] **Step 3:** Add `.ct-scene` to the `.ct-cam.is-clicking … { animation:
  none !important }` list, so the intro settle stops when a transition
  starts.
- [ ] **Step 4: Verify.** At 1440×900 on /contact:
  `document.documentElement.scrollHeight === innerHeight`, and the hero looks
  the same as before.

### Task 2: Animation engine — `k`, `render`, open/close builders, triggers

**Files:**
- Modify: `src/pages/Contact.jsx` — the constants block (lines 50–71), the
  GSAP `useEffect` (≈277–757), `setOpenState`, `openForm`/`closeForm`, the
  focus-trap effect (≈773–809), the portal JSX attributes.

**Interfaces (inside the effect):**
- Produces:
  - `render(k)`: the existing `renderClick` body, plus aperture blades via
    `style.transform` (`translateY(dpx)`, wrapper `rotate(deg)`, with
    `transform-box: view-box` on the SVG groups) instead of `setAttribute`.
  - `openFrom()`: returns a `gsap.timeline`.
  - `closeFrom()`: returns a `gsap.timeline`.
  - `startOpen(source)`, `startClose(source)`, with `source` one of
    `'click' | 'key' | 'gesture' | 'auto'`.
  - `actionsRef.current = { open, close, toggle }`.
  - DOM helper `setDialog(open: boolean)`: sets `inert`, `aria-modal`,
    `aria-expanded` (lens + CTA) and the `is-open` class directly.
- Removed: `drawZoom`, `toP`, `playP`, the follower, `ScrollTrigger.create`,
  `ScrollToPlugin`, `clickHooks`, `SCROLL_*`, `MAX_SPEED`, `PLAY_SECONDS`.

**Decisions:**
- `openFrom()`: if every value in `k` is 0, use the current open choreography
  (`buildClick` stages) fitted to `OPEN_DURATION`. Otherwise tween each key to
  1 in the same order, skipping press/glint, with total duration
  `OPEN_DURATION * max(0.3, 1 - k.reveal*0.5 - k.push*0.5)`.
- `closeFrom()`, built from the current values, offsets as fractions of the
  total `T = CLOSE_DURATION * max(0.4, progress)`:
  - rows + panel → 0 over 0–0.3T (`power2.out`);
  - reveal → 0 over 0.1–0.55T (`power2.inOut`);
  - dark, open, shut → 0 over 0.35–0.6T;
  - push → 0 over 0.3–1T (`power3.out`);
  - txt, nav → 0 over 0.55–1T (`power2.out`).
- `progress` means `(k.push + k.reveal + k.panel) / 3`.
- Starting either direction kills the running timeline (`tl.kill()`) before
  building the next one.
- Start of open: `is-clicking` on, will-change on, `setDialog(false)`. On
  complete: will-change off, `setDialog(true)`, focus the first field (or
  the success heading), then `setOpen(true)`.
- Start of close: `setDialog(false)`, and remember whether focus was inside
  the portal. On complete: clean up (as `finishClick(false)` does now), focus
  the lens with `preventScroll`, then `setOpen(false)` and the success reset.
- Gesture triggers: `ScrollTrigger.observe({ target: heroSection, type:
  'wheel,touch', tolerance: 12, preventDefault: true })`:
  - `onDown` (wheel down / swipe up) → open;
  - `onUp` → close, but only while opening;
  - ignored within `GESTURE_LOCK_MS` of the last gesture-triggered start;
  - `observer.disable()` once fully open; `enable()` when the close starts.
- Escape: one document keydown handler. Close if open or opening; turn back
  open if it's closing.
- Reduced motion (`matchMedia`): `openFrom`/`closeFrom` tween a single
  `fade` value over 0.3s with `power1.inOut`, drawn by the existing
  `drawFade` body.
- Tap and scroll modes merge into one; `mode` only decides the hint text
  (gesture + click on wider screens, tap on phones).
- No GSAP yet: `openForm`/`closeForm` fall back to `setDialog` + `setOpen`
  immediately (as now).

- [ ] **Step 1:** Implement the above. Keep `measure`/`applyGeometry` and the
  JSX look unchanged.
- [ ] **Step 2: Build.** Run `npx vite build`; expect `✓ built`, with no
  errors.
- [ ] **Step 3, check 1: timing.** Click the lens, log `performance.now()` at
  the click and at the open's `onComplete` (exposed for testing as
  `window.__ctHero = { state() }`). Expect ≈1200ms ±50. Close with Close:
  expect ≈700ms ±50. The first `render` call happens in the next rAF.
- [ ] **Check 2: scroll stays put.** During open and close, sample
  `scrollY` and `scrollHeight` every frame; expect constant values,
  `scrollY === 0`.
- [ ] **Check 3: frames.** rAF deltas during both directions: p95 ≤ 20ms
  with the tab in front (`page.bringToFront()`).
- [ ] **Check 4: turnarounds.** Click at 400ms, then again at 650ms. Expect
  `push` values (sampled every frame) to have no step > 0.08 between frames.
- [ ] **Check 5: momentum.** Wheel down 120, then wheel up within 200ms;
  expect it to keep opening.
- [ ] **Check 6: wheel inside the open form** at 1440×640: expect it to
  stay open and the panel's `scrollTop` to change.
- [ ] **Check 7: resize** while open, 1440 → 1100: expect it to stay open,
  with `--lx` updated.
- [ ] **Check 8: Escape mid-open** reverses; **phone 390×844**: tap lens →
  opens; Close → closes; no horizontal scroll.

### Task 3: Auto-close after a successful send

**Files:**
- Modify: `src/pages/Contact.jsx` — the success effect (≈842–845) and the
  success JSX (≈1074–1086).

- [ ] **Step 1:** Effect on `status === 'success'` (while open): start a
  `SUCCESS_HOLD_MS` timeout that calls `actionsRef.current?.close('auto')`.
  Clear it on cleanup, i.e. when `status` changes, the component unmounts,
  or a close starts. Clicking anywhere on the success panel calls
  `closeForm()`. The form resets (`setStatus('idle')`, empty values) only in
  the close's `onComplete`.
- [ ] **Step 2, check 1:** fill in valid values and send (dev mode resolves
  after 500ms). Expect the thank-you, then the close to start 1500ms ±100
  later and finish about 700ms after that, then the empty form on the next
  open.
- [ ] **Check 2:** send, then click Close at 500ms. Expect exactly one close
  (count the `onComplete` calls via `__ctHero`) and the timer not to fire.
- [ ] **Check 3:** reduced motion (`emulateMedia`): open and close are
  fades, about 300ms each.
- [ ] **Final:** `npx vite build` passes and `npm run lint` shows no new
  warnings in Contact.jsx. Screenshots go to the user. No commit.
