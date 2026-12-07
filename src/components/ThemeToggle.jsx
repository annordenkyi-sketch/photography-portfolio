import { toggleTheme, useTheme } from '../theme/theme.js'

// Sun / moon button that switches between light and dark. Shows a moon in
// light mode (switch to dark) and a sun in dark mode (switch to light); the
// two icons cross-fade with a small scale. Used in the public header and the
// admin top bar; `className` adds the place-specific look. `onToggle` (optional)
// runs after each switch (the admin uses it for its demo checklist).
export default function ThemeToggle({ className = '', onToggle }) {
  const theme = useTheme()
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      onClick={() => { toggleTheme(); onToggle?.() }}
      aria-label={label}
      title={label}
    >
      <svg className="theme-toggle-icon theme-toggle-sun" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
      </svg>
      <svg className="theme-toggle-icon theme-toggle-moon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
      </svg>
    </button>
  )
}
