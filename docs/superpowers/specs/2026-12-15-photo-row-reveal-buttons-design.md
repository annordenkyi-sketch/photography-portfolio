# Photo row, clip reveal, shared Button (short design)

Approved by the owner on 2026-12-15 ("go ahead and build it").

## Decisions the owner made
- **Arrow style:** an edge slide-in. The label moves left 6px while "→" slides in from the right edge. There is no circle.
- **Arrow on every text button,** including Cancel, Close, Delete and Reset. Back and Previous buttons get "←".
- **Heading clip reveal:** on the Portfolio page only.

## Part 1: Portfolio
- **Component:** `<PhotoRow />` in `src/components/showcase/PhotoRow.jsx` and `PhotoRow.css`.
  - It sits under the wall, inside `<main>`, on every category.
  - It uses the category's photos (All mixes every category), including admin uploads.
- **Layout:**
  - Height 280px on desktop and 200px on phones (≤760px).
  - Gap 14px, radius matching the wall tiles.
  - Each photo's width is height × its ratio. The ratio comes from the stored width/height, clamped to 0.66–1.6. Photos without stored dimensions take a 0.8, 1.5 or 1 ratio by position. Each box has that fixed ratio and the image uses `object-fit: cover`, so the layout never shifts.
  - Responsive WebP via the Unsplash `sized()` helper. Uploads use their thumbnail.
- **Track and loop:**
  - One track holding the sequence twice or more. It moves with a single `translate3d` and loops modulo the sequence width.
  - A short sequence repeats until it is at least 1.5 viewports wide, shuffled so no photo sits next to itself, including across the loop seam.
- **Motion:**
  - It drifts at `row.driftPxPerSec` (default 24).
  - It pauses on hover, on touch-down, and while focus is inside, and stops completely when the pause button is pressed.
  - It also pauses off screen (IntersectionObserver) and when the tab is hidden (visibilitychange).
  - Reduced motion: no drift.
  - Drag or swipe uses pointer events with momentum; a tap opens the photo.
  - The prev and next buttons move by about 70% of the visible width, eased.
  - The pause/play button satisfies WCAG 2.2.2.
- **Hover** (hover-capable devices only): the photo lifts and scales slightly and the others dim, like the wall.
- **Opening:** a photo opens the shared Lightbox, zooming from that photo; `getReturnRect` finds a visible copy of it.
- **Clip reveal:**
  - Animates clip-path from `inset(100% 0 0 0)` to `inset(0)` while the image scales from 1.15 to 1.
  - Timing is `reveal.durationMs` 900 with `reveal.ease` `cubic-bezier(0.16, 1, 0.3, 1)`, `reveal.staggerMs` 80 apart.
  - Each photo starts once its image has loaded, with a blurred preview behind it.
  - It plays once per element.
  - **Row:** the photos visible when the row first enters the view reveal one after another.
  - **Wall:** replaces the current first-screen entrance (rise and scale). Recycled tiles and category switches keep the existing fade.
  - **Headings:** "Like what you see?" is revealed line by line. The hero title already has a masked letter-by-letter reveal under the intro, and it stays.
  - **Reduced motion:** a short opacity fade.
- **Tuning:** `SHOWCASE.row` and `SHOWCASE.reveal` in `src/data/portfolioShowcase.js`.

## Part 2: Button
- **Component:** `<Button />` in `src/components/ui/Button.jsx` and `Button.css`.
  - **Props:** `variant` (primary | secondary | ghost | link), `size` (sm | md | lg), `tone="danger"`, `to` (Router Link), `href` (`<a>`), `loading`, `disabled`, `back` (uses ←), `arrow={false}` as an escape hatch, `className`, and everything else passed through.
  - **Markup:** `<span class="ui-btn__label">` and `<span class="ui-btn__icon" aria-hidden>` (→, ←, or a spinner).
- **Looks:** each area keeps its own look. Public buttons map onto the existing `xoon-btn` and `pk-book` styles. Admin buttons map onto the `btn-*` styles through area-scoped CSS (`.admin-layout .ui-btn …`) and the existing tokens.
- **Reveal:**
  - The label moves 6px left; the icon goes from opacity 0 and translateX(-8px) to visible.
  - 350ms ease-out, transform and opacity only.
  - The icon's room is always reserved.
  - Outline variants get a fill sweep (scaleX on a `::before`).
- **Touch** (hover: none): the arrow shows at rest, and the button scales to 0.97 on `:active`.
- **States:** reduced motion shows the arrow instantly. Disabled buttons have no reveal and opacity 0.5. Loading buttons swap the arrow for a spinner and set `aria-busy`.
- **Accessibility:** the accessible name is the label only, the focus ring stays visible, and the minimum height is 44px.
- **Exceptions:** `.ui-btn` gets exceptions to the site-wide animation kill in `index.css`.
- **Left out:**
  - icon-only buttons, and the theme toggle;
  - the wall and row tiles;
  - category and filter links, and tabs;
  - time-slot chips and calendar cells;
  - menu items, and the lightbox controls.
