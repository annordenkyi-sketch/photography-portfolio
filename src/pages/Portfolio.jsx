import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as portfolio from '../services/portfolioService.js'
import {
  PORTFOLIO_CATEGORIES,
  normalizeSlug,
  slugToLabel,
  categorySlugOf,
} from '../data/portfolioCategories.js'
import { useStudioProfile } from '../hooks/useStudioProfile.js'
import PublicNav from '../components/PublicNav.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import Button from '../components/ui/Button.jsx'
import ShowcaseIntro from '../components/showcase/ShowcaseIntro.jsx'
import DragCanvas from '../components/showcase/DragCanvas.jsx'
import LineReveal from '../components/showcase/LineReveal.jsx'

// Loaded when needed (not part of the first screen): the viewer when a
// photo is opened (and fetched in the background once the intro is over),
// the photo row once the intro has finished.
const loadLightbox = () => import('../components/Lightbox.jsx')
const Lightbox = lazy(loadLightbox)
const PhotoRow = lazy(() => import('../components/showcase/PhotoRow.jsx'))
const whenIdle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 1500 }) : window.setTimeout(fn, 200))
import { sized, isResizable } from '../utils/photoUrl.js'
import { isShowcaseCategory, introPlayedThisLoad, markIntroPlayed, introSettings } from '../data/portfolioShowcase.js'

// /portfolio — editorial layout:
//   menu over a full-width hero (big see-through category title +
//   breadcrumb) → sticky category bar → photo wall → photo row (a film
//   strip of the same photos, components/showcase/PhotoRow.jsx) →
//   "Like what you see?" band (its heading reveals line by line) → footer.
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
// Focal point of each hero photo (CSS object-position), so the subject
// stays in frame when the photo is cropped to fill the hero.
const HERO_FOCUS = {
  all: '50% 45%',
  wedding: '41% 24%',
  portrait: '50% 30%',
  event: '50% 40%',
  landscape: '50% 50%',
}

const HERO_PICK = {
  all: 'seed_6',
  wedding: 'seed_5',
  portrait: 'seed_9',
  event: 'seed_16',
  landscape: 'seed_17',
}


export default function Portfolio() {
  const profile = useStudioProfile()
  const studioName = profile.name || 'Perry Studios'
  const [allPhotos, setAllPhotos] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [searchParams] = useSearchParams()
  const [lightboxIndex, setLightboxIndex] = useState(null)

  // First-visit entrance vs. later browsing.
  const mountedAt = useRef(0)
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    mountedAt.current = performance.now()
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
  // Once the visitor has changed category, later walls cross-fade in.
  const [switched, setSwitched] = useState(false)
  if (activeSlug !== landingSlug && !switched) setSwitched(true)
  const wallEntrance = introPlaying && !revealed ? 'wait' : (switched || activeSlug !== landingSlug ? 'fade' : 'stagger')
  const wallRef = useRef(null)
  const rowRef = useRef(null)
  // The photo row's clip reveal plays once per visit (not after a filter switch).
  const [rowRevealed, setRowRevealed] = useState(false)
  const titleRef = useRef(null)
  const [wallZoom, setWallZoom] = useState(null) // { index, zoom, items, from: 'wall' | 'row' } while the viewer is open from the wall or the row

  // Browser tab title follows the category; restored when leaving.
  useEffect(() => {
    const prev = document.title
    document.title = activeSlug === 'all'
      ? `Portfolio · ${studioName}`
      : `${activeLabel} · Portfolio · ${studioName}`
    return () => { document.title = prev }
  }, [activeSlug, activeLabel, studioName])

  // Close the viewer when the category changes.
  const [viewerSlug, setViewerSlug] = useState(activeSlug)
  if (viewerSlug !== activeSlug) { setViewerSlug(activeSlug); setLightboxIndex(null); setWallZoom(null) }

  useEffect(() => {
    let cancelled = false
    const revokes = []
    async function load() {
      // All photos at once (not one after another). Uploaded photos (kept in
      // the browser) give only their small thumbnail here, which is what the
      // wall and the row show; the full-size file is read later, when the
      // viewer may need it (fullUrls below).
      const items = (await Promise.all(portfolio.listPublicPhotos().map(async (p) => {
        if (p.src) return { ...p, resolvedSrc: p.src, resolvedThumb: null }
        const thumb = await portfolio.resolveThumbUrl(p).catch(() => null)
        if (!thumb) return null
        if (thumb.startsWith('blob:')) revokes.push(thumb)
        return { ...p, resolvedSrc: thumb, resolvedThumb: thumb, upload: true }
      }))).filter(Boolean)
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

  // Full-size uploaded photos, read one by one once the intro has finished
  // (for the viewer); revoked when the page closes.
  const [fullUrls, setFullUrls] = useState({})
  useEffect(() => {
    if (!loaded || introPlaying) return undefined
    const uploads = allPhotos.filter((p) => p.upload)
    if (!uploads.length) return undefined
    let cancelled = false
    const made = []
    const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 300))
    idle(async () => {
      for (const p of uploads) {
        if (cancelled) break
        const url = await portfolio.resolveFullUrl(p).catch(() => null)
        if (!url) continue
        made.push(url)
        if (!cancelled) setFullUrls((m) => ({ ...m, [p.id]: url }))
      }
    })
    return () => { cancelled = true; made.forEach((u) => URL.revokeObjectURL(u)) }
  }, [loaded, introPlaying, allPhotos])
  // The viewer's photo: the large size (an upload's full file once read).
  const fullSrc = (p) => (p.upload ? (fullUrls[p.id] || p.resolvedSrc) : sized(p.resolvedSrc, 2000))

  const photos = useMemo(() => {
    if (activeSlug === 'all') return allPhotos
    return allPhotos.filter((p) => categorySlugOf(p.category) === activeSlug)
  }, [allPhotos, activeSlug])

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
  const heroSrcValue = heroPhoto ? (heroPhoto.upload ? (fullUrls[heroPhoto.id] || heroPhoto.resolvedSrc) : heroPhoto.resolvedSrc) : null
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
      src: p.upload ? (fullUrls[p.id] || p.resolvedSrc) : sized(p.resolvedSrc, 2000),
      alt: photoAlt(p),
      title: p.title,
      category: p.category,
    })),
    [photos, fullUrls],
  )

  // ---- Showcase helpers ----
  const wallPhotos = useMemo(() => photos.map((p) => ({ ...p, alt: photoAlt(p) })), [photos])
  // Wall tiles and the intro use uncropped photos (the tile crops with CSS),
  // so the viewer can zoom from a tile to the full photo seamlessly.
  const wallSrc = (p, w) => (isResizable(p.resolvedSrc) ? sized(p.resolvedSrc, w) : (p.resolvedThumb || p.resolvedSrc))
  // The photos the wall shows first on landing (reported by the wall, up to
  // 6, with the exact files it asked for). The intro waits for these and
  // flashes the first few, so nothing is downloaded twice.
  const [firstShots, setFirstShots] = useState(null)
  // (a small category can show the same photo twice on the first screen:
  // it flashes once)
  const introImages = useMemo(() => {
    const seen = new Set()
    return (firstShots || []).filter((x) => x.src && !seen.has(x.src) && seen.add(x.src))
  }, [firstShots])
  const introReady = loaded && (firstShots !== null || !showcase || photos.length === 0)

  // After the intro: the photo row mounts (a moment later, when the browser
  // is idle) and the viewer's code is fetched in the background.
  const [rowReady, setRowReady] = useState(false)
  useEffect(() => {
    if (introPlaying) return undefined
    const id = whenIdle(() => { setRowReady(true); loadLightbox() })
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : window.clearTimeout(id))
  }, [introPlaying])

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
      src: fullSrc(p),
      alt: p.alt,
      title: p.title,
      category: p.category,
      ratio: wallRef.current?.ratioFor(i) || null,
      placeholder: i === photo ? zoom.src : wallSrc(p, 480),
    }))
    setWallZoom({ index: photo, zoom, items, from: 'wall' })
  }

  // Tap on the photo row: the same viewer, zooming out of that photo.
  function openFromRow(photo, zoom) {
    const items = wallPhotos.map((p, i) => ({
      src: fullSrc(p),
      alt: p.alt,
      title: p.title,
      category: p.category,
      ratio: rowRef.current?.ratioFor(i) || null,
      placeholder: i === photo ? zoom.src : wallSrc(p, 480),
    }))
    setWallZoom({ index: photo, zoom, items, from: 'row' })
  }

  // The hero photo fills the whole hero (cover), cropped around its focal point.
  // The hero photo is the top of the first screen once the intro lifts:
  // high priority, and the intro waits for it as well (heroLoaded).
  const heroLoaded = useRef(false)
  const heroImg = (src, extraClass, priority) => (
    <img
      key={src}
      ref={priority ? (el) => { if (el && el.complete && el.naturalWidth) heroLoaded.current = true } : undefined}
      onLoad={priority ? () => { heroLoaded.current = true } : undefined}
      onError={priority ? () => { heroLoaded.current = true } : undefined}
      className={`pf-hero-img${extraClass ? ` ${extraClass}` : ''}`}
      style={{ objectPosition: HERO_FOCUS[activeSlug] || '50% 40%' }}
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
    />
  )

  return (
    <div className="xoon-shell" id="top">
      <a href="#main" className="xoon-skip">Skip to content</a>

      {/* Transparent over the hero photo (as on Home), so the photo reaches the top. */}
      <PublicNav />

      {/* ---------- Hero ---------- */}
      <header className="pf-hero">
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

      {/* The footer reveal stays inside this box, so it never shows over the hero. */}
      <div className="sf-stage">
      <main id="main" className="pf-main">
        {/* ---------- Photo grid ---------- */}
        {!loaded ? null : photos.length === 0 ? (
          <div className="pf-empty" role="status">
            <p>No photos in this category yet.</p>
            <Button to="/portfolio" variant="link">See all work</Button>
          </div>
        ) : showcase ? (
          // Showcase: draggable endless wall (keyboard: arrows + Enter).
          <section className="sc-wall" aria-label={`${heroTitle} photos`}>
            <DragCanvas
              photos={wallPhotos}
              label={heroTitle}
              srcFor={wallSrc}
              onOpen={openFromWall}
              entrance={wallEntrance}
              onFirstScreen={(list) => setFirstShots((v) => v || list)}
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

        {/* ---------- Photo row (every category; All mixes them) ----------
            Its space is kept from the start (no layout shift); the row itself
            mounts once the intro has finished. */}
        {loaded && wallPhotos.length > 0 && (
          <div className="pr-slot">
            {rowReady && (
              <Suspense fallback={null}>
                <PhotoRow
                  photos={wallPhotos}
                  label={heroTitle}
                  srcFor={wallSrc}
                  onOpen={openFromRow}
                  apiRef={rowRef}
                  reveal={!rowRevealed}
                  onRevealed={() => setRowRevealed(true)}
                />
              </Suspense>
            )}
          </div>
        )}

        {/* ---------- Call to action ---------- */}
        <section className="pf-cta" aria-labelledby="pf-cta-head">
          <LineReveal as="h2" id="pf-cta-head" className="xoon-heading">Like what you see?</LineReveal>
          <Button to="/packages">Book a Session</Button>
        </section>
      </main>

      <SiteFooter />
      </div>

      <Suspense fallback={null}>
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
          getReturnRect={(i) => (wallZoom.from === 'row' ? rowRef : wallRef).current?.returnRectFor(i) || null}
          onClose={() => { if (wallZoom.from === 'wall') wallRef.current?.showAll(); setWallZoom(null) }}
        />
      )}
      </Suspense>

      {introPlaying && (
        <ShowcaseIntro
          title="Portfolio"
          images={introImages}
          variant={introVariant}
          ready={introReady}
          progress={() => Math.min(heroLoaded.current ? 1 : 0, showcase ? wallRef.current?.firstScreenProgress?.() ?? 0 : 1)}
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
