# Frosted glass footer — one shared component (short design)

Approved by the owner on 2026-12-12 ("go ahead and build it").

## Intent
Every footer in the product is one component, so one change updates all of
them, and it gets a frosted-glass look. Only the footers change: no other
content, pages or layouts.

## Inventory (before)
- `src/components/PublicFooter.jsx`, used by Home, Portfolio and Packages.
- `.xoon-footer*` rules in `src/index.css` (~6391-6500).
- Leftovers: the empty "9. Site Footer" comment block in `index.css` (~5399)
  and the unused `footer:` data in `src/data/homeContent.js`.
- Admin: no footer. Contact: no footer, by the owner's earlier request, and
  it stays that way.

## Decisions
- **Component:** `src/components/SiteFooter.jsx` and `src/components/SiteFooter.css`,
  with `variant="public"` (the default) or `"admin"`. The glass styling is
  identical in both.
  - Public: Home, Portfolio and Packages.
  - Admin: a new slim bar at the end of `.admin-main`, reading
    "Perry Studios · Demo data · v<package.json version>".
- **Content (public):**
  - brand (studio name and short line);
  - quick links: Home, Portfolio, Packages, Contact;
  - contact: phone, email, location, as today via `realContact`;
  - social icons: Instagram, WhatsApp and TikTok only, each shown only when
    set in Settings (option B; no Facebook or YouTube);
  - a "Book now" pill going to `/packages`;
  - a divider, then the bottom row: © line, theme toggle, Back to top.
- **Backdrop:** a real Portfolio photo (the first public photo's thumbnail),
  dimmed with a gradient into the page background. It is a normal image with
  no blur layer of its own, and only the panel has `backdrop-filter`.
  Coloured glows were rejected: the project's design rules ban glowing shapes.
- **Glass:**
  - 28px corners; margin 24px (16px on phones).
  - Tint tokens: 12% white in dark mode, 60% in light mode.
  - `blur(18px) saturate(160%)`, also with the `-webkit-` prefix.
  - 1px border of white at 20%, a large soft shadow, and an inset top
    highlight.
  - Grain: a tiny inline SVG noise at about 5% opacity.
- **Fallbacks:** a near-opaque tint under
  `@supports not (backdrop-filter: blur(1px))` and the `-webkit-` version, and
  under `prefers-reduced-transparency: reduce`.
- **Motion:** fade and rise over 0.5s (opacity and transform only) when the
  footer scrolls into view, using IntersectionObserver. None with reduced
  motion; content is visible without JS.
- **Phones:** one stacked column, 44px tap targets.
- **Links:** soft underline on hover, and the site focus ring.
- **Font:** inherits the page font, as the footer does today (Manrope on the
  public shell, Aptos in the admin). No new font.
- **Override of the project's uiux-pro-max rules** ("no glassmorphism,
  no backdrop-filter, no noise overlays"): the owner explicitly asked for it,
  for the footer only.

## Approaches considered
1. A photo backdrop with glass on the panel only. **Chosen:** it is cheap to
   scroll and uses a real photo.
2. Blurred accent-colour glows. Rejected by the design rules (glowing
   shapes).
3. Separate footers per area. Rejected: the owner wants one place.

## Checks
- Glass properties and fallbacks.
- One footer per page; none on Contact.
- The admin bar.
- AA contrast of footer text against the glass in both themes.
- Social option B.
- Frame rate on the Portfolio wall.
- Screenshots: Home, Portfolio, Packages and Admin; desktop and phone; light
  and dark.

## Addendum (2026-12-12): background reveal (approved: "go ahead and build it")
Replaces the plain glass brief. Social icons stay Instagram, WhatsApp and TikTok,
each shown only when set (owner confirmed).

- **Reveal, CSS only:**
  - The public footer is the last element on the page, with `position: sticky; bottom: 0` and a z-index below `<main>`.
  - `<main>` gets a solid `--color-bg` background, `z-index: 1`, 32px bottom corners, `overflow: clip` and a soft shadow, all scoped with `main:has(~ .site-footer--reveal)`.
  - Sticky stays in flow, so there is no added margin, no layout shift, no jump at the end and no second scrollbar.
- **ResizeObserver:**
  - Measures the footer and sets `--sf-h`.
  - The reveal is on only when the footer height is at most `innerHeight` and reduced motion is off. Otherwise the footer is a normal glass footer.
  - The admin variant never reveals.
- **Keyboard:** focusing a footer link while the footer is covered scrolls to the end, so the link is visible. Nothing is hidden and there are no pointer-events tricks.
- **Parallax and stagger:** CSS scroll-driven animations.
  - `<main>` gets `view-timeline-name: --sf-curtain`, and its parent gets `timeline-scope`.
  - Animation range: `exit 0px` to `exit var(--sf-h)`.
  - The photo layer and the panel rise from 40px down to 0 (20px on phones). The columns fade and rise in turn.
  - Applies only under `@supports (animation-timeline: view()) and (timeline-scope: none)`. Firefox gets the reveal without the parallax.
  - Transform and opacity only, and the animation only moves while scrolling.
  - No JS scroll listeners and no library: the project has none.
- **Behind the glass:**
  - "Graduates tossing their caps", the first Portfolio photo.
  - Amber radial-gradient glows under the dimming layer, so the worst-case contrast still holds.
  - In reveal mode the dimming is even all the way up, so the rounded curtain edge reads against it.
- **Wordmark:** left out (behind 18px blur it reads as a smudge).
- **Checks to add:**
  - The reveal is sticky and stays the same height.
  - No scroll jump: `scrollHeight` is the same before, during and after the reveal, and with the booking pop-up open.
  - Focus scrolls the footer into view.
  - The reveal turns off when the footer is taller than the screen and under reduced motion.
  - Parallax progress during the reveal.
  - Frame rate on the Portfolio wall.
