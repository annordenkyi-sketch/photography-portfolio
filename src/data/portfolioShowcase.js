import { PORTFOLIO_CATEGORIES } from './portfolioCategories.js'

// Portfolio "showcase" mode: a preloader intro plus a draggable, endless
// photo wall instead of the grid. `categories: 'all'` turns it on for every
// category in the shared list (data/portfolioCategories.js), including the
// All view; or list slugs, e.g. ['wedding', 'portrait']. All tuning is here.

export const SHOWCASE = {
  categories: 'all',

  // ---- Preloader intro: one for the whole Portfolio section ----------
  // Plays every time the Portfolio is opened: the full version the first
  // time in a page load (any category), the `short` version after that;
  // never on filter switches. Add ?intro=1 to force the full one.
  intro: {
    preloadCount: 10,     // photos fetched while the counter runs
    minCountMs: 900,      // counter phase lasts at least this long
    minTotalMs: 2500,     // the whole intro lasts at least this long, even with cached photos
    flashCount: 4,        // photos flashed in masked frames
    flashStepMs: 170,     // gap between flashes
    flashRevealMs: 420,   // each frame's clip-path reveal
    liftMs: 900,          // curtain wipe up that uncovers the page
    skipLiftMs: 450,      // curtain when the visitor skips
    letterStepMs: 40,     // heading letters slide up this far apart
    tilesAfterLiftMs: 250,// photos start appearing this long into the lift
    skipAfterMs: 1000,    // "Skip" shows after this
    maxWaitMs: 1500,      // longest the progress line waits for the flash photos (then it carries on)
    timeoutMs: 6000,      // hard limit from the moment it appears: it always finishes
    reducedCountMs: 650,  // prefers-reduced-motion: the counter runs this long…
    reducedFadeMs: 350,   // …then a short fade (about 1.2s in all)

    // Opening the Portfolio again later in the same visit: a quick version
    // (about 1.2s). Any setting above can be overridden here.
    short: {
      minCountMs: 150,
      minTotalMs: 950,
      flashCount: 2,
      flashStepMs: 100,
      flashRevealMs: 260,
      liftMs: 450,
      skipLiftMs: 350,
      letterStepMs: 30,
      tilesAfterLiftMs: 150,
      skipAfterMs: 600,
      maxWaitMs: 700,
    },
  },

  // Changing category with the filter: the new photos cross-fade in.
  switchFadeMs: 400,

  // ---- Draggable wall ----------------------------------------------------
  drag: {
    friction: 0.93,       // speed kept per frame after letting go (0.9 = stops quickly, 0.96 = long glide)
    dragFactor: 1,        // wall movement per pixel of pointer movement
    maxSpeed: 80,         // cap on the throw speed (px per frame)
    tapSlop: 6,           // a press that moves less than this (px) is a tap, not a drag
    keyStep: 22,          // arrow-key nudge (px per frame of speed)
    depthScale: 0.16,     // tiles at the edges shrink by up to this much
    tiltPerSpeed: 0.08,   // degrees the wall tilts per px/frame of speed
    maxTilt: 5,           // degrees
    hoverParallax: 6,     // px the hovered photo shifts with the pointer (mouse only)
    layoutScaleMin: 0.56, // smallest size of the wall layout (phones)
    density: 0.62,        // tile size factor: smaller = more, smaller photos on screen (1 = original large tiles)
    densityPhone: 0.7,    // phones: a little larger than desktop (keeps dragging smooth; ~10–14 photos on screen)
    depthScalePhone: 0,   // phones: no edge shrink (it restyles every tile each frame)
    poolSizeDesktop: 80,  // most tiles in the page at once on wider screens (recycled as you drag)
    poolSizePhone: 40,    // … and on phones (screens up to phoneMaxWidth)
    phoneMaxWidth: 760,
    marginPx: 160,        // tiles are always prepared at least this far outside the view…
    marginScreens: 0.25,  // …and up to a quarter screen beyond each edge (nearest first, within the pool)
    blurPx: 24,           // width of the tiny blurred preview shown while a photo loads
    idleLoadMs: 120,      // off-screen photos start loading this long after the visible ones
    entranceStepMs: 45,   // first appearance: tiles come in this far apart
    fadeInMs: 400,        // each photo fades in over its placeholder when loaded
  },
}

export const isShowcaseCategory = (slug) => (
  SHOWCASE.categories === 'all'
    ? PORTFOLIO_CATEGORIES.some((c) => c.slug === slug)
    : SHOWCASE.categories.includes(slug)
)

// Settings for one run of the intro: 'full' or 'short'.
export const introSettings = (variant) => (
  variant === 'short' ? { ...SHOWCASE.intro, ...SHOWCASE.intro.short } : SHOWCASE.intro
)

// Whether the full intro has already played in this page load (then later
// visits get the short one). Kept in memory only (never in sessionStorage /
// localStorage), so a fresh load or refresh shows the full one again; set
// only once a full intro has finished.
let introPlayed = false
export const introPlayedThisLoad = () => introPlayed
export function markIntroPlayed() { introPlayed = true }
