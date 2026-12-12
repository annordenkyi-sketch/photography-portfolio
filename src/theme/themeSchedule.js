// =========================================================================
// When the site is light and when it is dark (theme mode "Auto").
//
// Change the day hours here. Light mode between LIGHT_START and LIGHT_END
// (the visitor's own device clock), dark mode outside them.
// =========================================================================
export const LIGHT_START = '06:00'
export const LIGHT_END = '18:00'

// true: Auto also follows the visitor's system setting when it asks for
// dark (otherwise the time of day decides alone).
export const AUTO_USES_SYSTEM = false

// true: instead of the fixed hours, estimate today's sunrise and sunset
// from the date and the time zone's rough location (no location
// permission, no network). Falls back to the fixed hours when the time
// zone isn't in SUN_ZONES or the estimate looks wrong.
export const USE_SUN_TIMES = false
export const SUN_ZONES = {
  // time zone: [latitude, longitude] of its main city
  'Africa/Accra': [5.6, -0.2],
  'Africa/Lagos': [6.5, 3.4],
  'Africa/Abidjan': [5.3, -4.0],
  'Africa/Nairobi': [-1.3, 36.8],
  'Africa/Johannesburg': [-26.2, 28.0],
  'Africa/Cairo': [30.0, 31.2],
  'Europe/London': [51.5, -0.1],
  'Europe/Paris': [48.9, 2.4],
  'Europe/Berlin': [52.5, 13.4],
  'America/New_York': [40.7, -74.0],
  'America/Chicago': [41.9, -87.6],
  'America/Los_Angeles': [34.1, -118.2],
  'America/Toronto': [43.7, -79.4],
  'Asia/Dubai': [25.2, 55.3],
  'Asia/Kolkata': [22.6, 88.4],
  'Australia/Sydney': [-33.9, 151.2],
}

// Saved mode ("auto" | "light" | "dark"), shared by the public site and the admin.
export const STORAGE_KEY = 'perry:theme'
// Browser UI colour (address bar on phones): the page background per theme.
export const THEME_COLOR = { light: '#F4F2EE', dark: '#121211' }
// Dev only (localhost): ?theme-time=21:30 (or 05:59:55) fakes the clock.
export const DEV_TIME_PARAM = 'theme-time'

export const THEME_CONFIG = {
  LIGHT_START, LIGHT_END, AUTO_USES_SYSTEM, USE_SUN_TIMES, SUN_ZONES, STORAGE_KEY, THEME_COLOR, DEV_TIME_PARAM,
}

// -------------------------------------------------------------------------
// The functions below are also copied into index.html as an inline script
// (vite.config.js), so the theme is set before the page paints. Keep each
// one self-contained: no imports, only its arguments and browser globals.
// -------------------------------------------------------------------------

// Theme for a moment in time: { theme, nextMs (next switch), period }.
// period: 'morning' (light), 'evening' (dark after LIGHT_END), 'night'
// (dark before LIGHT_START), 'system'.
export function computeAuto(nowMs, cfg, systemDark) {
  if (cfg.AUTO_USES_SYSTEM && systemDark) return { theme: 'dark', nextMs: null, period: 'system' }
  const now = new Date(nowMs)
  const toMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0) }
  let start = toMin(cfg.LIGHT_START)
  let end = toMin(cfg.LIGHT_END)
  if (cfg.USE_SUN_TIMES) {
    try {
      const zone = cfg.SUN_ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone]
      if (zone) {
        const rad = Math.PI / 180
        const day = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000)
        const decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (day + 10)) * rad
        const cosH = -Math.tan(zone[0] * rad) * Math.tan(decl)
        if (cosH > -1 && cosH < 1) {
          const half = Math.acos(cosH) / rad / 15 // hours from solar noon to sunset
          const noon = 12 - zone[1] / 15 - now.getTimezoneOffset() / 60 // local clock time
          const sunrise = Math.round((noon - half) * 60)
          const sunset = Math.round((noon + half) * 60)
          if (sunrise > 180 && sunrise < 600 && sunset > 900 && sunset < 1380) { start = sunrise; end = sunset }
        }
      }
    } catch { /* keep the fixed hours */ }
  }
  const at = (dayOffset, minutes) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, Math.floor(minutes / 60), minutes % 60).getTime()
  const m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
  if (m >= start && m < end) return { theme: 'light', nextMs: at(0, end), period: 'morning' }
  if (m < start) return { theme: 'dark', nextMs: at(0, start), period: 'night' }
  return { theme: 'dark', nextMs: at(1, start), period: 'evening' }
}

// Dev clock: "HH:MM" or "HH:MM:SS" → that time today (ms), or null.
export function fakeNow(value, realNowMs) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(value || '').trim())
  if (!m) return null
  const d = new Date(realNowMs)
  d.setHours(Number(m[1]), Number(m[2]), Number(m[3] || 0), 0)
  return d.getTime()
}

// Runs inline in <head> before anything paints: saved mode, else Auto.
export function bootTheme(cfg, computeAutoFn, fakeNowFn) {
  const root = document.documentElement
  let mode = 'auto'
  try {
    const saved = localStorage.getItem(cfg.STORAGE_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'auto') mode = saved
  } catch { /* storage blocked: Auto */ }
  let now = Date.now()
  try {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      const fake = fakeNowFn(new URLSearchParams(location.search).get(cfg.DEV_TIME_PARAM), now)
      if (fake) now = fake
    }
  } catch { /* real clock */ }
  const systemDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const theme = mode === 'auto' ? computeAutoFn(now, cfg, systemDark).theme : mode
  root.setAttribute('data-theme', theme)
  root.setAttribute('data-theme-mode', mode)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', cfg.THEME_COLOR[theme])
}
