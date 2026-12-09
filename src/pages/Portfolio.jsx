import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as portfolio from '../services/portfolioService.js'
import {
  PORTFOLIO_CATEGORIES,
  normalizeSlug,
  slugToLabel,
  categorySlugOf,
} from '../data/portfolioCategories.js'
import { useStudioProfile } from '../hooks/useStudioProfile.js'
import Lightbox from '../components/Lightbox.jsx'
import PublicNav from '../components/PublicNav.jsx'
import PublicFooter from '../components/PublicFooter.jsx'
import ShowcaseIntro from '../components/showcase/ShowcaseIntro.jsx'
import DragCanvas from '../components/showcase/DragCanvas.jsx'
import { SHOWCASE, isShowcaseCategory, introPlayedThisLoad, markIntroPlayed, introSettings } from '../data/portfolioShowcase.js'

// /portfolio — editorial layout:
//   menu over a full-width hero (big see-through category title +
//   breadcrumb) → sticky category bar → uniform 4:5 photo grid →
//   "Like what you see?" band → footer.
// The hero photo, title and breadcrumb follow the active category.
// ?category=<slug> links (e.g. /portfolio?category=wedding) stay valid.
//
// Motion (CSS: "PORTFOLIO MOTION" in index.css; all off under reduced
// motion):
// - Entrance: hero photo fades in with a slow settle, then the title,
//   breadcrumb, category bar and photos follow with a short stagger.
//   (The page-to-page fade lives in hooks/usePageTransition.js.)
// - Browsing: switching category crossfades the hero photo, re-plays the
//   title, slides the tab underline across, and staggers the new photos
//   in. Photos further down fade up as they scroll into view. The viewer
//   fades open and each photo fades in when you page through.
//
// Showcase categories (SHOWCASE.categories in data/portfolioShowcase.js —
// Wedding for now): a preloader intro once per session, then a draggable
// endless photo wall instead of the grid (with a "grid view" switch), and
// the viewer zooms out of the tapped photo.

// Entrance delays (ms) for the first visit; after that, category
// switches use short delays so browsing feels quick.
const ENTRANCE = { title: 180, crumbs: 300, tabs: 420, photos: 540 }
const BROWSE = { title: 0, crumbs: 90 }
const PHOTO_STEP = 70 // gap between photos appearing together (first entrance)
const BROWSE_PHOTO_STEP = 25 // gap on later category switches: quick
const PHOTO_STEP_CAP = 8 // never wait longer than 8 steps

// Preferred hero photo per category (falls back to the first photo in
// that category if one is hidden or removed in Admin).
const HERO_PICK = {
  all: 'seed_6',
  wedding: 'seed_5',
  portrait: 'seed_9',
  event: 'seed_16',
  landscape: 'seed_17',
}

// Unsplash CDN images can be re-sized on request; uploaded photos (blob:
// URLs) are used as-is.
function sized(url, w, h) {
  if (!url || !url.includes('images.unsplash.com')) return url
  const u = new URL(url)
  u.searchParams.set('w', String(w))
  if (h) u.searchParams.set('h', String(h))
  else u.searchParams.delete('h')
  u.searchParams.set('fit', 'crop')
  u.searchParams.set('fm', 'webp')
  u.searchParams.set('q', '80')
  return u.toString()
}
const isResizable = (url) => Boolean(url && url.includes('images.unsplash.com'))

export default function Portfolio() {
  const profile = useStudioProfile()
  const studioName = profile.name || 'Perry Studios'
  const [allPhotos, setAllPhotos] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [searchParams] = useSearchParams()
  const [lightboxIndex, setLightboxIndex] = useState(null)

  // First-visit entrance vs. later browsing.
  const mountedAt = useRef(performance.now())
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 1200)
    return () => clearTimeout(t)
  }, [])
  const delays = entered ? BROWSE : ENTRANCE
  // Read inside the scroll-reveal observer callback (a closure).
  const enteredRef = useRef(false)
  useEffect(() => { enteredRef.current = entered }, [entered])

  const activeSlug = normalizeSlug(searchParams.get('category'))
  const activeLabel = slugToLabel(activeSlug) || 'All'
  const heroTitle = activeSlug === 'all' ? 'Portfolio' : activeLabel

  // ---- Showcase mode (intro + drag wall) ----
  const showcase = isShowcaseCategory(activeSlug)
  // One intro for the whole Portfolio section, every time the Portfolio is
  // opened (any category, direct link or from another page): the full
  // version the first time in a page load, a quick ~1.2s version after that
  // (in-memory flag only, so a refresh brings the full one back).
  // Switching category with the filter never replays it: the new photos
  // cross-fade in. ?intro=1 forces the full version, for testing.
  const [introVariant] = useState(() => (
    !introPlayedThisLoad() || searchParams.get('intro') === '1' ? 'full' : 'short'
  ))
  const introS = introSettings(introVariant)
  const [introPlaying, setIntroPlaying] = useState(true)
  const [introAtLanding] = useState(introPlaying)
  const [landingSlug] = useState(activeSlug)
  // With the intro, the landing category's heading rises letter by letter
  // as the curtain lifts, and keeps that form afterwards.
  const letters = introAtLanding && activeSlug === landingSlug
  // The wall waits under the intro until the curtain lifts. It never
  // depends on the intro finishing: once the intro is gone (or was never
  // shown) the wall shows.
  const [revealed, setRevealed] = useState(false)
  const switched = useRef(false)
  if (activeSlug !== landingSlug) switched.current = true
  const wallEntrance = introPlaying && !revealed ? 'wait' : (switched.current ? 'fade' : 'stagger')
  const wallRef = useRef(null)
  const titleRef = useRef(null)
  // The hero shows the whole photo below the menu band: keep the band's
  // height (it changes with the screen width) in --pf-band on the hero.
  const heroRef = useRef(null)
  useLayoutEffect(() => {
    const hero = heroRef.current
    const nav = document.querySelector('.xoon-nav')
    if (!hero || !nav) return undefined
    const set = () => hero.style.setProperty('--pf-band', `${Math.round(nav.getBoundingClientRect().height)}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(nav)
    return () => ro.disconnect()
  }, [])
  const [wallZoom, setWallZoom] = useState(null) // { index, zoom } while the viewer is open from the wall

  // Browser tab title follows the category; restored when leaving.
  useEffect(() => {
    const prev = document.title
    document.title = activeSlug === 'all'
      ? `Portfolio · ${studioName}`
      : `${activeLabel} · Portfolio · ${studioName}`
    return () => { document.title = prev }
  }, [activeSlug, activeLabel, studioName])

  // Close the viewer when the category changes.
  useEffect(() => { setLightboxIndex(null); setWallZoom(null) }, [activeSlug])

  useEffect(() => {
    let cancelled = false
    const revokes = []
    async function load() {
      const items = []
      for (const p of portfolio.listPublicPhotos()) {
        const src = await portfolio.resolveFullUrl(p)
        if (!src) continue
        if (src.startsWith('blob:')) revokes.push(src)
        // Uploaded photos can't be resized on request: the wall uses their
        // stored thumbnail instead of the full original.
        let thumb = null
        if (src.startsWith('blob:')) {
          thumb = await portfolio.resolveThumbUrl(p).catch(() => null)
          if (thumb && thumb.startsWith('blob:')) revokes.push(thumb)
        }
        items.push({ ...p, resolvedSrc: src, resolvedThumb: thumb })
      }
      if (!cancelled) {
        // Photos whose category matches none of the filters can't be shown
        // under any category: say so in the console.
        const lost = items.filter((p) => !categorySlugOf(p.category))
        if (lost.length) console.warn('[Portfolio] photos with an unknown category (not shown under any filter):', lost.map((p) => `${p.id} "${p.category}"`))
        setAllPhotos(items)
        setLoaded(true)
      }
    }
    load()
    return () => {
      cancelled = true
      for (const u of revokes) URL.revokeObjectURL(u)
    }
  }, [])

  const photos = useMemo(() => {
    if (activeSlug === 'all') return allPhotos
    return allPhotos.filter((p) => categorySlugOf(p.category) === activeSlug)
  }, [allPhotos, activeSlug, activeLabel])

  const heroPhoto = useMemo(() => {
    const pool = activeSlug === 'all' ? allPhotos : photos
    return pool.find((p) => p.id === HERO_PICK[activeSlug]) || pool[0] || allPhotos[0] || null
  }, [allPhotos, photos, activeSlug])

  // Fade photos up as they scroll into view. The grid is re-keyed per
  // category, so a switch re-plays this for the new set. Photos that come
  // into view together appear one after another (PHOTO_STEP apart); on the
  // first visit they wait until the title and tabs have arrived.
  useEffect(() => {
    const els = document.querySelectorAll('.pf-reveal:not(.is-visible)')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-visible'))
      return undefined
    }
    const io = new IntersectionObserver((entries) => {
      const sinceMount = performance.now() - mountedAt.current
      const base = Math.max(0, ENTRANCE.photos - sinceMount)
      let step = 0
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const el = entry.target
        const gap = enteredRef.current ? BROWSE_PHOTO_STEP : PHOTO_STEP
        el.style.transitionDelay = `${Math.round(base + Math.min(step, PHOTO_STEP_CAP) * gap)}ms`
        el.classList.add('is-visible')
        io.unobserve(el)
        step += 1
      }
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [photos, activeSlug])

  // Hero photo crossfade: the previous photo stays underneath while the
  // new one fades in on top.
  // `swap` is fixed when a layer is created (first photo: settle-zoom;
  // later category switches: quick crossfade), so it never re-animates.
  const [heroLayers, setHeroLayers] = useState({ prev: null, cur: null, swap: false })
  const heroSrcValue = heroPhoto ? heroPhoto.resolvedSrc : null
  useEffect(() => {
    if (!heroSrcValue) return
    setHeroLayers((l) => (l.cur === heroSrcValue ? l : { prev: l.cur, cur: heroSrcValue, swap: enteredRef.current }))
  }, [heroSrcValue])

  // Sliding underline under the active category tab.
  const tabsListRef = useRef(null)
  const tabRefs = useRef({})
  const [indicator, setIndicator] = useState(null)
  useLayoutEffect(() => {
    const list = tabsListRef.current
    if (!list) return undefined
    function measure() {
      const el = tabRefs.current[activeSlug]
      if (!el) return
      setIndicator({
        x: el.offsetLeft,
        y: el.offsetTop + el.offsetHeight - 2,
        w: el.offsetWidth,
      })
      // Phones: the tabs are one swipeable row — keep the active tab in view.
      if (list.scrollWidth > list.clientWidth) {
        list.scrollTo({ left: Math.max(0, el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2) })
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    return () => ro.disconnect()
  }, [activeSlug])

  const lightboxItems = useMemo(
    () => photos.map((p) => ({
      src: sized(p.resolvedSrc, 2000),
      alt: photoAlt(p),
      title: p.title,
      category: p.category,
    })),
    [photos],
  )

  // ---- Showcase helpers ----
  const wallPhotos = useMemo(() => photos.map((p) => ({ ...p, alt: photoAlt(p) })), [photos])
  // Wall tiles and the intro use uncropped photos (the tile crops with CSS),
  // so the viewer can zoom from a tile to the full photo seamlessly.
  const wallSrc = (p, w) => (isResizable(p.resolvedSrc) ? sized(p.resolvedSrc, w) : (p.resolvedThumb || p.resolvedSrc))
  // 480px: the size most wall tiles use, so the intro also fills their cache.
  // Intro photos: one from each category for the flashes, then the first
  // photos of the category being landed on (all preloaded while it plays).
  const introImages = useMemo(() => {
    const picks = []
    const seen = new Set()
    const add = (p) => { if (p && !seen.has(p.id)) { seen.add(p.id); picks.push(p) } }
    PORTFOLIO_CATEGORIES.filter((c) => c.slug !== 'all')
      .forEach((c) => add(allPhotos.find((p) => categorySlugOf(p.category) === c.slug)))
    photos.slice(0, SHOWCASE.intro.preloadCount).forEach(add)
    return picks.map((p) => ({ src: wallSrc(p, 480) }))
    // Fixed at landing: later filter changes don't touch the intro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPhotos])

  // Curtain lifting: heading letters slide up one by one, then the photos.
  function handleReveal() {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const h1 = titleRef.current
    if (h1 && !reduced) {
      h1.querySelectorAll('.pf-letter').forEach((el, i) => {
        el.animate(
          [{ transform: 'translate3d(0, 110%, 0)' }, { transform: 'none' }],
          { duration: introVariant === 'short' ? 560 : 760, delay: 120 + i * introS.letterStepMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
        )
      })
    }
    h1?.classList.remove('is-waiting')
    window.setTimeout(() => setRevealed(true), reduced ? 0 : introS.tilesAfterLiftMs)
  }
  function handleIntroDone() {
    if (introVariant === 'full') markIntroPlayed()
    setIntroPlaying(false)
  }
  // Intro gone (its overlay removed, the page no longer inert): focus
  // returns to the page heading rather than being left on the body.
  const wasIntro = useRef(introPlaying)
  useLayoutEffect(() => {
    if (wasIntro.current && !introPlaying) {
      const a = document.activeElement
      if (!a || a === document.body) titleRef.current?.focus({ preventScroll: true })
    }
    wasIntro.current = introPlaying
  }, [introPlaying])

  // Tap on the wall: open the viewer zooming out of that tile.
  function openFromWall(photo, zoom) {
    const items = wallPhotos.map((p, i) => ({
      src: sized(p.resolvedSrc, 2000),
      alt: p.alt,
      title: p.title,
      category: p.category,
      ratio: wallRef.current?.ratioFor(i) || null,
      placeholder: i === photo ? zoom.src : wallSrc(p, 480),
    }))
    setWallZoom({ index: photo, zoom, items })
  }

  // Each hero layer: a soft blurred copy filling the band (behind), then the
  // whole photo, uncropped, on top.
  const heroImg = (src, extraClass, priority) => [
    <span
      key={`fill-${src}`}
      className={`pf-hero-fill${extraClass ? ` ${extraClass}` : ''}`}
      style={{ backgroundImage: `url("${sized(src, 64)}")` }}
      aria-hidden="true"
    />,
    <img
      key={src}
      className={`pf-hero-img${extraClass ? ` ${extraClass}` : ''}`}
      src={sized(src, 1920)}
      srcSet={isResizable(src)
        ? [960, 1440, 1920, 2400].map((w) => `${sized(src, w)} ${w}w`).join(', ')
        : undefined}
      sizes="100vw"
      width="1920"
      height="1080"
      alt=""
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
    />,
  ]

  return (
    <div className="xoon-shell" id="top">
      <a href="#main" className="xoon-skip">Skip to content</a>

      <PublicNav band />

      {/* ---------- Hero ---------- */}
      <header className="pf-hero" ref={heroRef}>
        {heroLayers.prev && heroImg(heroLayers.prev, '', false)}
        {/* First visit: fade + slow settle; later switches: quick crossfade */}
        {heroLayers.cur && heroImg(heroLayers.cur, heroLayers.swap ? 'pf-hero-img--swap' : 'pf-hero-img--in', true)}
        <div className="pf-hero-scrim" aria-hidden="true" />
        <div className="pf-hero-content">
          {letters ? (
            // Showcase intro: the title slides up letter by letter as the
            // curtain lifts (screen readers get the whole word).
            <h1
              key={`t-${heroTitle}-letters`}
              ref={titleRef}
              tabIndex={-1}
              className={`pf-hero-title pf-letters${introPlaying ? ' is-waiting' : ''}`}
            >
              <span className="sc-sr">{heroTitle}</span>
              <span aria-hidden="true">
                {[...heroTitle].map((ch, i) => (
                  <span key={i} className="pf-letter-mask"><span className="pf-letter">{ch}</span></span>
                ))}
              </span>
            </h1>
          ) : (
            <h1
              key={`t-${heroTitle}`}
              ref={titleRef}
              tabIndex={-1}
              className={`pf-hero-title pf-in${entered ? ' is-quick' : ''}`}
              style={{ '--pf-delay': `${delays.title}ms` }}
            >
              {heroTitle}
            </h1>
          )}
          <nav aria-label="Breadcrumb">
            <ol
              key={`c-${activeSlug}`}
              className={`pf-crumbs pf-in${entered ? ' is-quick' : ''}`}
              style={{ '--pf-delay': `${delays.crumbs}ms` }}
            >
              <li><Link to="/home">Home</Link></li>
              {activeSlug === 'all' ? (
                <li aria-current="page">Portfolio</li>
              ) : (
                <>
                  <li><Link to="/portfolio">Portfolio</Link></li>
                  <li aria-current="page">{activeLabel}</li>
                </>
              )}
            </ol>
          </nav>
        </div>
      </header>

      {/* ---------- Category bar ---------- */}
      <nav
        className="pf-tabs pf-in"
        aria-label="Portfolio categories"
        style={{ '--pf-delay': `${ENTRANCE.tabs}ms` }}
      >
        <ul className="pf-tabs-list" ref={tabsListRef}>
          {indicator && (
            <li
              className="pf-tabs-indicator"
              aria-hidden="true"
              style={{
                width: `${indicator.w}px`,
                transform: `translate(${indicator.x}px, ${indicator.y}px)`,
              }}
            />
          )}
          {PORTFOLIO_CATEGORIES.map((cat) => {
            const isActive = cat.slug === activeSlug
            return (
              <li key={cat.slug}>
                <Link
                  ref={(el) => { tabRefs.current[cat.slug] = el }}
                  to={cat.slug === 'all' ? '/portfolio' : `/portfolio?category=${cat.slug}`}
                  className={`pf-tab${isActive ? ' is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {cat.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <main id="main" className="pf-main">
        {/* ---------- Photo grid ---------- */}
        {!loaded ? null : photos.length === 0 ? (
          <div className="pf-empty" role="status">
            <p>No photos in this category yet.</p>
            <Link to="/portfolio" className="xoon-text-link">See all work →</Link>
          </div>
        ) : showcase ? (
          // Showcase: draggable endless wall (keyboard: arrows + Enter).
          <section className="sc-wall" aria-label={`${heroTitle} photos`}>
            <DragCanvas
              key={activeSlug}
              photos={wallPhotos}
              label={heroTitle}
              srcFor={wallSrc}
              onOpen={openFromWall}
              entrance={wallEntrance}
              apiRef={wallRef}
            />
          </section>
        ) : (
          // Categories without the showcase (see SHOWCASE.categories): grid.
          <ul key={activeSlug} className={`pf-grid${entered ? ' is-browsing' : ''}`} aria-label={`${heroTitle} photos`}>
            {photos.map((p, i) => (
              <li key={p.id} className="pf-reveal">
                <button
                  type="button"
                  className="pf-tile"
                  onClick={() => setLightboxIndex(i)}
                  aria-label={`Open “${p.title || p.category}” full size`}
                >
                  <img
                    src={sized(p.resolvedSrc, 800, 1000)}
                    srcSet={isResizable(p.resolvedSrc)
                      ? [480, 800, 1200].map((w) => `${sized(p.resolvedSrc, w, Math.round(w * 1.25))} ${w}w`).join(', ')
                      : undefined}
                    sizes="(min-width: 1024px) 33vw, 50vw"
                    alt={photoAlt(p)}
                    width="800"
                    height="1000"
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* ---------- Call to action ---------- */}
        <section className="pf-cta" aria-labelledby="pf-cta-head">
          <h2 id="pf-cta-head" className="xoon-heading">Like what you see?</h2>
          <Link to="/packages" className="xoon-btn">Book a Session</Link>
        </section>
      </main>

      <PublicFooter />

      {lightboxIndex != null && lightboxItems.length > 0 && (
        <Lightbox
          items={lightboxItems}
          startIndex={Math.min(lightboxIndex, lightboxItems.length - 1)}
          onClose={() => setLightboxIndex(null)}
          className="lightbox--animated"
        />
      )}

      {wallZoom && (
        <Lightbox
          items={wallZoom.items}
          startIndex={wallZoom.index}
          zoom={wallZoom.zoom}
          getReturnRect={(i) => wallRef.current?.returnRectFor(i) || null}
          onClose={() => { wallRef.current?.showAll(); setWallZoom(null) }}
        />
      )}

      {introPlaying && (
        <ShowcaseIntro
          title="Portfolio"
          images={introImages}
          variant={introVariant}
          ready={loaded}
          onReveal={handleReveal}
          onDone={handleIntroDone}
        />
      )}
    </div>
  )
}

// Alt text: title plus caption where they add detail.
function photoAlt(p) {
  const parts = [p.title, p.caption].filter(Boolean)
  return parts.length ? parts.join(' — ') : `${p.category} photo`
}
