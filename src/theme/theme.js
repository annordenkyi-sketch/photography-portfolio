import { useSyncExternalStore } from 'react'

// Light / dark theme for the whole site (public pages and admin share it).
//
// The theme is the `data-theme` attribute on <html> ("light" | "dark").
// index.html sets it before React renders (no flash of the wrong theme):
// the visitor's saved choice if there is one, otherwise their system
// setting. The toggle saves a manual choice under STORAGE_KEY; with no
// saved choice the site keeps following the system setting live.
//
// Every colour comes from CSS variables in src/index.css (THEME TOKENS);
// this file only flips the attribute and the browser's theme-color.

export const STORAGE_KEY = 'perry:theme'
// Browser UI colour (address bar on phones): the page background per theme.
const THEME_COLOR = { light: '#F4F2EE', dark: '#121211' }
// How long the colour glide runs when switching (matches the CSS).
const SWITCH_MS = 300

const listeners = new Set()
let switchTimer = 0

const mq = (q) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null)

function systemTheme() {
  return mq('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light'
}

export function getSavedTheme() {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' ? v : null
  } catch {
    return null
  }
}

export function getTheme() {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function apply(theme, animate) {
  const root = document.documentElement
  if (root.dataset.theme === theme) return
  // Smooth colour glide only when the visitor switches, never on load, and
  // not with reduced motion.
  if (animate && !mq('(prefers-reduced-motion: reduce)')?.matches) {
    root.classList.add('theme-switching')
    window.clearTimeout(switchTimer)
    switchTimer = window.setTimeout(() => root.classList.remove('theme-switching'), SWITCH_MS)
  }
  root.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  listeners.forEach((fn) => fn())
}

export function setTheme(theme) {
  try { localStorage.setItem(STORAGE_KEY, theme) } catch { /* private mode: still switch for this visit */ }
  apply(theme, true)
}

export function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark')
}

function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Follow the system setting while there's no saved choice, and keep other
// open tabs in step with a choice made here.
if (typeof window !== 'undefined') {
  mq('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => {
    if (!getSavedTheme()) apply(systemTheme(), true)
  })
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) apply(getSavedTheme() || systemTheme(), true)
  })
}

// Current theme for React components.
export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => 'light')
}
