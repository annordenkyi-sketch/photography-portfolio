# Glass Footer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every footer with one shared frosted-glass `<SiteFooter />` (public + admin variants).

**Architecture:** One React component plus one CSS file imported by the component. A photo backdrop sits behind a glass panel; only the panel uses `backdrop-filter`. The admin variant is a slim one-line bar in the same glass.

**Tech Stack:** React 19, Vite, plain CSS tokens, Playwright checks via MCP (`browser_run_code_unsafe`).

**Spec:** docs/superpowers/specs/2026-12-12-glass-footer-design.md

## Global Constraints
- Change only footers; no other content, pages or layouts.
- No commits, pushes, branches or tags (owner rule).
- No new dependencies.
- Colours from tokens only. Glass tint: dark mode 12% white; light mode 60% white. Border: white at 20%.
- `backdrop-filter: blur(18px) saturate(160%)` plus `-webkit-`. Radius 28px. Margin 24px (16px on phones).
- Social icons: Instagram, WhatsApp and TikTok only, each shown only when set.
- Contact page keeps no footer.
- Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.
- 44px tap targets on phones.

## Review Focus
1. Light theme over a dark photo: footer text must stay AA (≥4.5:1). The tint plus scrim decide this. Check 2 measures it.
2. The theme switch while the footer is visible (auto mode at 18:00): the tokens must swap and no hard-coded colour may remain. Check 5 runs it in both themes.
3. No photos (all hidden): the backdrop falls back to the page background, with no broken image. Check 1 hides all photos.
4. JS-less or IntersectionObserver-less render: the footer must not stay invisible. The `.sf-anim` class is added by JS only, so without JS it never hides.
5. Admin pages with short content: the bar sits at the bottom of the content area and doesn't overlap the sidebar. Check 3 measures it on the dashboard at phone width.

---

### Task 1: Shared public SiteFooter, old footer removed

**Files:**
- Create: `src/components/SiteFooter.jsx`, `src/components/SiteFooter.css`
- Modify: `src/pages/Home.jsx`, `src/pages/Portfolio.jsx`, `src/pages/Packages.jsx` (import and tag swap only)
- Delete: `src/components/PublicFooter.jsx`; the `.xoon-footer*` rules and the empty "9. Site Footer" comment block in `src/index.css`; `footer:` in `src/data/homeContent.js`
- Test: `.superpowers/sdd/2026-12-12-glass-footer/check-footer.js`

**Interfaces:**
- Produces: `export default function SiteFooter({ variant = 'public' | 'admin' })`
- Root element: `<footer class="site-footer site-footer--{variant}">`
  - `.sf-backdrop` holds an `<img>` with `alt=""`.
  - `.sf-panel` is the glass.
- Public content:
  - `.sf-brand`
  - `nav.sf-links`, labelled "Footer"
  - `address.sf-contact`
  - `ul.sf-social`
  - `a.sf-book` to `/packages`
  - `.sf-bottom`, containing the © line, `ThemeToggle` and `a.sf-top`
- Visible-on-scroll class: `.sf-anim` (added by JS) and `.is-in`.

- [ ] **Step 1: Write the failing check.** Group `structure`:
  - On /home, /portfolio and /packages: exactly one `footer.site-footer--public`, and no `.xoon-footer`.
  - On /contact: no `footer` element.
  - The panel's computed `backdropFilter` (or `webkitBackdropFilter`) contains `blur(18px)` and `saturate(1.6)`.
  - `borderRadius` is `28px`.
  - Links: Home, Portfolio, Packages and Contact; `.sf-book` has href `/packages`.
  - With an empty profile there's no `.sf-social`. With instagram, whatsapp and tiktok set, there are exactly 3 social links and no Facebook or YouTube.
  - With every photo hidden, `.sf-backdrop img` is absent and the page has no console errors.
- [ ] **Step 2: Run it.** Expected: FAIL, "no footer.site-footer--public".
- [ ] **Step 3: Implement SiteFooter (public) and its CSS, swap it into the 3 pages, and delete the old files and rules.**
  - The backdrop photo is `listPublicPhotos()[0]` via `resolveThumbUrl`. Revoke `blob:` URLs on unmount.
  - Glass tokens:
    - `--sf-tint`: `rgba(255,255,255,.60)` in light; `rgba(255,255,255,.12)` under `[data-theme="dark"]`.
    - `--sf-tint-solid` for the fallback.
    - `--sf-border`: `rgba(255,255,255,.2)`.
    - Shadow and highlight.
  - Text uses `--color-text` and `--color-text-muted`.
- [ ] **Step 4: Run it.** Expected: `structure: PASS`.

### Task 2: Admin variant

**Files:** Modify `src/components/admin/AdminLayout.jsx` (one line after `</section>`), `vite.config.js` (`define: { __APP_VERSION__ }` from package.json), `SiteFooter.jsx` and `SiteFooter.css`.

**Interfaces:** consumes `SiteFooter({ variant })` from Task 1.

- [ ] **Step 1: Write the failing check.** Group `admin`:
  - /admin/dashboard has one `footer.site-footer--admin` inside `.admin-main`.
  - Its text matches `/Perry Studios · Demo data · v0\.0\.0/`.
  - The panel has the same `backdropFilter` and radius as on public pages.
  - Its height is under 90px.
  - At a 390px width it is inside the viewport, with no horizontal scroll.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** One line: studio name · Demo data · `v${__APP_VERSION__}`.
- [ ] **Step 4: Run it.** Expected: `admin: PASS`, and `structure` still passes.

### Task 3: Fallbacks, motion, contrast, performance

**Files:** `SiteFooter.css` and `SiteFooter.jsx`.

- [ ] **Step 1: Write the failing check.** Groups:
  - `contrast`: in both themes, sample the panel's rendered pixels behind the text. Screenshot the panel with the text hidden, take the brightest or darkest pixel, then compute the contrast ratio with the text and muted-text colours. Each must be ≥ 4.5.
  - `fallback`: with `prefers-reduced-transparency` emulated (the CDP `Emulation.setEmulatedMedia` feature), the panel's computed `backdropFilter` is `none` and the tint alpha is ≥ 0.9.
  - `motion`:
    - Scrolling to the footer adds `.is-in`.
    - Before that, the panel opacity is < 1.
    - With reduced motion, the opacity is 1 immediately and there's no transition.
  - `perfWall`: on /portfolio, the median frame time of the drag benchmark with the footer present is within 10% of the footer's `display:none` baseline.
- [ ] **Step 2: Run it.** Expected: FAIL on fallback and motion.
- [ ] **Step 3: Implement.**
  - The `@supports not` fallback, both the standard and `-webkit-` forms.
  - The `prefers-reduced-transparency` fallback.
  - IntersectionObserver entrance: 500ms, `cubic-bezier(0.23,1,0.32,1)`, translateY(16px) to 0, plus opacity.
  - Reduced-motion opt-out.
  - Raise the tint if contrast fails.
- [ ] **Step 4: Run all groups.** Expected: all PASS.
- [ ] **Step 5: Regression and screenshots.**
  - Run `check-theme.js`, `npm run lint` (0 errors) and `npm run build`.
  - Take screenshots: Home, Portfolio, Packages and Admin × desktop (1280) and phone (390) × light and dark.

### Task 4: Background reveal (addendum in spec)
**Files:** `SiteFooter.jsx` (`useReveal`: ResizeObserver, `--sf-h`, reduced motion, focus scroll), `SiteFooter.css` (sticky reveal, `main:has(~ …)` curtain, scroll-driven parallax and stagger, glows).
- [ ] **Step 1: Write the failing check.** Group `reveal` in check-footer.js.
  - On /home at 1280×860:
    - The footer has class `site-footer--reveal` and computed position `sticky`.
    - Main has z-index 1, a 32px bottom radius and `overflow: clip`.
    - `scrollHeight` stays the same at the top, the middle of the reveal and the end.
    - In the middle of the reveal, the panel transform is not `none`. At the end, the panel opacity is 1 and the transform is `none`.
    - Focusing the first footer link from the top scrolls to the end.
  - At 390×560 the footer is taller than the screen, so there's no reveal class.
  - Under reduced motion there's no reveal class.
  - The admin footer has no reveal class.
  - Opening the booking pop-up on /packages at the end of the page leaves `scrollY` and `scrollHeight` unchanged.
- [ ] **Step 2: Run.** Expected: FAIL, no `site-footer--reveal`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all groups and bench-footer.js.** Expected: PASS; the frame rate with the footer is within 10% of the frame rate without it.
