import { useEffect, useState } from 'react'
import { onAutoSwitch } from '../theme/theme.js'

// A small note when Auto switches the theme by itself while the page is
// open (e.g. at 18:00): "Switched to dark mode (it's evening). Change in the
// menu." Shown for a few seconds; screen readers hear it (role=status).
const SHOW_MS = 5000

export default function ThemeToast() {
  const [note, setNote] = useState(null)
  useEffect(() => {
    let timer = 0
    const off = onAutoSwitch(({ theme, period }) => {
      setNote(`Switched to ${theme} mode (it's ${period}). Change in the menu.`)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setNote(null), SHOW_MS)
    })
    return () => { off(); window.clearTimeout(timer) }
  }, [])
  return (
    <div className="theme-toast-region" role="status" aria-live="polite">
      {note && <p className="theme-toast">{note}</p>}
    </div>
  )
}
