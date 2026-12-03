import { useCallback, useEffect, useRef, useState } from 'react'

// Short confirmation message at the bottom of the page ("Booking added.").
// Returns [toastElement, showToast]. The live region is always rendered so
// screen readers announce each new message.
export default function useToast(duration = 3500) {
  const [message, setMessage] = useState('')
  const timer = useRef(0)

  const show = useCallback((text) => {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), duration)
  }, [duration])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const element = (
    <div className="admin-toast-region" role="status" aria-live="polite">
      {message && <div className="admin-toast">{message}</div>}
    </div>
  )
  return [element, show]
}
