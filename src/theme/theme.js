import { useSyncExternalStore } from 'react'
import { THEME_CONFIG, STORAGE_KEY, THEME_COLOR, DEV_TIME_PARAM, computeAuto, fakeNow } from './themeSchedule.js'

// Light / dark theme for the whole site (public pages and admin share it).
//
// Mode (saved under STORAGE_KEY): 'auto' (default: light in the daytime,
// dark at night — day hours in themeSchedule.js), 'light' or 'dark' (a
// manual choice that overrides Auto until the visitor picks Auto again).
//
// The theme is the `data-theme` attribute on <html> ("light" | "dark");
// index.html sets it before the page paints (no flash). Every colour comes
// from CSS variables in src/index.css (THEME TOKENS); this file only flips
// the attribute, the browser's theme-color, and schedules the next switch:
// one timer for the next day/night boundary (no polling), re-checked when
// the tab becomes visible again, after a wake from sleep, a clock or time
// zone change, and when another tab changes the mode.

export { STORAGE_KEY }
export const MODES = ['auto', 'light', 'dark']
// How long the colour glide runs when switching (matches the CSS).
const SWITCH_MS = 300

const listeners = new Set()
const toastListeners = new Set()
let switchTimer = 0
let boundaryTimer = 0

const mq = (q) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null)

// ---- Clock (dev: ?theme-time=21:30 on localhost fakes it) ----
let clockOffset = 0
if (typeof window !== 'undefined') {
  try {
    const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    if (import.meta.env.DEV || local) {
      const fake = fakeNow(new URLSearchParams(location.search).get(DEV_TIME_PARAM), Date.now())
      if (fake) clockOffset = fake - Date.now()
    }
  } catch { /* real clock */ }
}
const now = () => Date.now() + clockOffset

// ---- Mode and theme ----
export function getMode() {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' || v === 'auto' ? v : 'auto'
  } catch {
    return typeof document !== 'undefined' ? document.documentElement.dataset.themeMode || 'auto' : 'auto'
  }
}

export function getTheme() {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function resolve(mode = getMode()) {
  if (mode !== 'auto') return { theme: mode, nextMs: null, period: null }
  return computeAuto(now(), THEME_CONFIG, !!mq('(prefers-color-scheme: dark)')?.matches)
}

function apply(theme, animate) {
  const root = document.documentElement
  if (root.dataset.theme === theme) return false
  // Smooth colour glide on a switch, never on load, and not with reduced motion.
  if (animate && !mq('(prefers-reduced-motion: reduce)')?.matches) {
    root.classList.add('theme-switching')
    window.clearTimeout(switchTimer)
    switchTimer = window.setTimeout(() => root.classList.remove('theme-switching'), SWITCH_MS)
  }
  root.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  return true
}

const emit = () => listeners.forEach((fn) => fn())

// Work out the theme now, apply it, and set one timer for the next switch.
// `announce`: when Auto changes the theme on its own, show the toast.
function refresh({ animate = true, announce = false } = {}) {
  if (typeof document === 'undefined') return
  const mode = getMode()
  const info = resolve(mode)
  document.documentElement.dataset.themeMode = mode
  const changed = apply(info.theme, animate)
  if (changed && announce && mode === 'auto' && info.period !== 'system') {
    toastListeners.forEach((fn) => fn({ theme: info.theme, period: info.period }))
  }
  window.clearTimeout(boundaryTimer)
  boundaryTimer = 0
  if (mode === 'auto' && info.nextMs) {
    // A little after the boundary; long delays are capped (browsers limit
    // timers to ~24.8 days, and a day is the most we ever need).
    const delay = Math.min(Math.max(info.nextMs - now() + 250, 250), 26 * 3600 * 1000)
    boundaryTimer = window.setTimeout(() => refresh({ announce: true }), delay)
  }
  emit()
}

export function setMode(mode) {
  if (!MODES.includes(mode)) return
  try { localStorage.setItem(STORAGE_KEY, mode) } catch { /* private mode: still switch for this visit */ }
  document.documentElement.dataset.themeMode = mode
  refresh({ animate: true })
}

// Header / top-bar button: Auto → Light → Dark → Auto.
export function cycleMode() {
  const order = MODES
  setMode(order[(order.indexOf(getMode()) + 1) % order.length])
}

// ---- Keep it right over time (no polling loop) ----
if (typeof window !== 'undefined') {
  // First run: the theme is already set by index.html; just schedule.
  queueMicrotask(() => refresh({ animate: false }))
  const recheck = () => refresh({ announce: true })
  // Back to the tab (timers in background tabs are delayed by the browser).
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recheck() })
  window.addEventListener('focus', recheck)
  // Restored from the back/forward cache.
  window.addEventListener('pageshow', (e) => { if (e.persisted) recheck() })
  // Sleep, clock or time zone change: every few minutes compare the wall
  // clock with the monotonic clock (and the time zone); only if they no
  // longer agree is the theme re-checked.
  let lastWall = Date.now()
  let lastMono = performance.now()
  let lastZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  window.setInterval(() => {
    const wall = Date.now()
    const mono = performance.now()
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const drift = Math.abs((wall - lastWall) - (mono - lastMono))
    if (drift > 60000 || zone !== lastZone) recheck()
    lastWall = wall; lastMono = mono; lastZone = zone
  }, 5 * 60 * 1000)
  mq('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => { if (THEME_CONFIG.AUTO_USES_SYSTEM) recheck() })
  // Another tab changed the mode.
  window.addEventListener('storage', (e) => { if (e.key === STORAGE_KEY) refresh({ animate: true }) })
  // Dev helper for checks: window.__perryTheme.setTime('19:00').
  if (import.meta.env.DEV) {
    window.__perryTheme = {
      setTime(value) { const f = fakeNow(value, Date.now()); if (f) clockOffset = f - Date.now() },
      recheck,
    }
  }
}

// ---- React ----
function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const snapshot = () => `${getMode()}|${getTheme()}`

// { mode: 'auto' | 'light' | 'dark', theme: 'light' | 'dark' }
export function useThemeMode() {
  const [mode, theme] = useSyncExternalStore(subscribe, snapshot, () => 'auto|light').split('|')
  return { mode, theme }
}

// Current theme ('light' | 'dark') for components that only need that.
export function useTheme() {
  return useThemeMode().theme
}

// Auto switched on its own: { theme, period } (the toast listens).
export function onAutoSwitch(fn) {
  toastListeners.add(fn)
  return () => toastListeners.delete(fn)
}
