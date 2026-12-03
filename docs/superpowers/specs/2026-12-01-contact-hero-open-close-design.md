# Contact hero: time-based open and close — design

Date: 2026-12-01 · Status: awaiting approval · Approach chosen: **A**

## Why

On /contact, getting back from the form to the hero takes too long, and the
zoom in and out stutters and jumps. The visitor should get a clean, quick
transition in both directions, every time, however they trigger it.

## Goals

- Open ≈ 1.2s, close ≈ 0.7s, both eased (never linear), both moving on the
  first frame after the action.
- After a successful send: thank-you shows ~1.5s (a click closes it sooner),
  then the same fast close runs automatically.
- Nothing moves the scroll position, changes the page height or resizes during
  a transition. After close the page is at the top of the hero.
- Only transform, opacity and clip-path animate; 60fps; no React state
  changes while an animation runs; images and code loaded beforehand.
- Click, Escape or scrolling mid-transition turns it around from the current
  point, with no jump.
- prefers-reduced-motion: a simple fade both ways.

## Non-goals / keep as is

Design and look of the hero and form, the form fields, validation, Netlify
email routing, header, the hero photo, no footer, the rest of the site. No new
packages.

## Anti-goals (failure even if it "works")

- Scrolling inside the open form (small screens) closes it or loses typing.
- Trackpad momentum flips the animation back and forth.
- Any visible snap where one animation hands over to another.

## Approaches considered

- **A. Time-based open/close, scroll only as a trigger — chosen.** One drawing
  function, time-based tweens, the page never scrolls, so there is nothing to
  hand over between and no scroll position to restore.
- B. Two states with View Transitions / Motion — rejected: a click
  mid-transition skips to the end (a jump), the deep zoom runs on a flat
  snapshot (blurry), and Motion would be a new package.
- C. Keep the scroll-driven zoom and repair it — rejected: scroll and timer
  still meet mid-way (today's jump source), and returning a 4.5-screen page to
  the top on every close means moving the scroll position.

## Design

**Layout.** The scroll track goes away: the hero is exactly one screen
(100svh) on every width and the page doesn't scroll (nothing sits below it).
Removed: SCROLL_SCREENS, SCROLL_SMOOTHING, MAX_SPEED, PLAY_SECONDS, the
per-frame scroll follower, ScrollTrigger.create and ScrollToPlugin.

**One state, one renderer.** A plain object `k` holds every stage value
(press, glint, push, text, nav, shut, dark, open, reveal, panel, rows[]).
A single `render(k)` turns it into transform / opacity / clip-path — the
current click design (press glow, glint, push into the lens, aperture, dark,
circular reveal of the backdrop, panel, staggered rows). `drawZoom` (the
scroll version) is deleted, so there is only one look and nothing to swap.
Aperture blades move by CSS `transform` instead of SVG attributes.

**Open.** From rest: the current open choreography, fitted to
`OPEN_DURATION = 1.2`. From part-way (turned around mid-close): each value
tweens from where it is to 1 in the same stage order, time scaled by the
distance left (minimum ~0.35s); press/glint are skipped.

**Close.** Its own timeline, never `reverse()` (reversing runs the open's
ease-outs backwards, which is today's slow-start close). Built from the
current values: rows + panel fade out first, the circle closes onto the lens,
the black lifts, the photo pulls back, heading/hint/header return. Ease-out
curves so it moves on frame one and lands softly. `CLOSE_DURATION = 0.7`,
scaled by how far open it is (minimum ~0.3s).

**Turning around.** Starting either direction kills the other timeline and
builds the new one from the current `k`, so values are continuous — no jump.

**Triggers.**
- Lens click / Enter / "Contact us" → open; again mid-open → close.
- Close button, Escape → close.
- Wheel down / swipe up on the hero (`ScrollTrigger.observe`, already
  bundled, with a minimum distance) → open. Wheel up / swipe down while it's
  opening → close.
- Once fully open, the observer is off: wheel and touch scroll the form
  normally and never close it.
- After a wheel/swipe-triggered change, further wheel/swipe input is ignored
  for ~300ms so trackpad momentum can't flip it. Clicks and keys aren't
  locked.

**No React during the animation.** The dialog's `inert`, `aria-modal`,
`aria-expanded` and the focus trap are set directly on the elements when a
transition starts or ends; React state is only updated after an animation
finishes. Focus moves into the form when the open completes, and back to the
lens (no scrolling) when the close completes.

**After a successful send.** The thank-you replaces the form (as now). A
1.5s timer — cleared by Close, Escape, a click on the panel, or leaving the
page — then runs the normal close. The form resets to empty only after the
close has finished.

**Rendering cost.**
- will-change only on the moving layers, only while animating.
- The circular clip applies to the plain backdrop, not the form.
- The photo layer stops drawing once it's fully black (as now).
- The panel's glass blur is removed (identical look over the dark backdrop).
- The intro "settle" and lens-pulse animations stop as soon as a transition
  starts.
- The photo is decoded and GSAP starts loading on page load, as now. If
  someone clicks before GSAP has loaded, the form simply appears, as now.

**Reduced motion.** Same structure; open and close are a 0.3s opacity
cross-fade.

**Resize mid-transition.** Geometry is recomputed and the current `k` is
redrawn, so the animation carries on from the same point.

## Verification

In the browser at 1440×900 and 390×844:

- open and close durations, from timestamps;
- `scrollY` stays 0 and the document height doesn't change;
- frame timings from requestAnimationFrame during both directions, with no
  long frames;
- rapid clicks, Escape mid-open, and wheel up mid-open turn around smoothly;
- successful send → automatic close after ~1.5s;
- reduced-motion fade;
- build passes.

## Left to the builder

Exact per-stage offsets and eases inside the 1.2s / 0.7s, the observer's
minimum distance, and the minimum durations for part-way turns.
