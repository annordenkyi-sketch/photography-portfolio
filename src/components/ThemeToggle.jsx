import { cycleMode, useThemeMode } from '../theme/theme.js'

// Theme button with three modes: Auto (follows the time of day), Light and
// Dark. Each click moves Auto → Light → Dark → Auto. The icon shows the
// mode (half sun / half moon for Auto); the label and tooltip say the mode
// and, for Auto, what it is showing now — e.g. "Auto (Dark)". Used in the
// public header and the admin top bar; `className` adds the place-specific
// look. `onToggle` (optional) runs after each change (the admin uses it for
// its demo checklist).
const NAMES = { auto: 'Auto', light: 'Light', dark: 'Dark' }
const NEXT = { auto: 'light', light: 'dark', dark: 'auto' }

export default function ThemeToggle({ className = '', onToggle }) {
  const { mode, theme } = useThemeMode()
  const current = mode === 'auto' ? `Auto (${NAMES[theme]})` : NAMES[mode]
  const next = NEXT[mode] === 'auto' ? 'Auto (follows the time of day)' : NAMES[NEXT[mode]]
  const label = `Theme: ${current}. Switch to ${next}`
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      data-mode={mode}
      onClick={() => { cycleMode(); onToggle?.() }}
      aria-label={label}
      title={`Theme: ${current} — click for ${next}`}
    >
      <svg className="theme-toggle-icon theme-toggle-sun" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
      </svg>
      <svg className="theme-toggle-icon theme-toggle-moon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
      </svg>
      {/* Auto: half sun (rays on the left), half moon (filled right half). */}
      <svg className="theme-toggle-icon theme-toggle-auto" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="5" />
        <path d="M12 7a5 5 0 0 1 0 10Z" fill="currentColor" stroke="none" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M2.5 12h2M4.6 19.4 6 18" />
      </svg>
    </button>
  )
}
