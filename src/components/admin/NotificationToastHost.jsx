import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import NotificationIcon from './NotificationIcon.jsx'
import { formatRelativeTime } from '../../utils/formatRelativeTime.js'
import { ADD_EVENT_NAME, STORAGE_KEY_NAME } from '../../services/notificationsService.js'

const TYPE_LABEL = {
  new_booking: 'New booking',
  payment_received: 'Payment received',
  booking_cancelled: 'Booking cancelled',
  shoot_tomorrow: 'Shoot reminder',
  payment_failed: 'Payment failed',
}

// Shows a short toast in the corner when a notification is ADDED while the
// admin is open (same tab via custom event, another tab via storage event).
// Notifications that already existed on arrival are not popped up — they're
// counted on the bell and listed on the Notifications page.
export default function NotificationToastHost({ onOpen }) {
  const [toasts, setToasts] = useState([]) // [{ id, notification }]

  useEffect(() => {
    function pushToast(notification) {
      if (!notification) return
      const id = `${notification.id}-${Date.now()}`
      setToasts((t) => [...t, { id, notification }])
      // Auto-dismiss after 5s
      window.setTimeout(() => {
        setToasts((t) => t.filter((x) => x.id !== id))
      }, 5000)
    }

    function onCustom(e) {
      pushToast(e.detail)
    }

    function onStorage(e) {
      if (e.key !== STORAGE_KEY_NAME || !e.newValue) return
      try {
        const next = JSON.parse(e.newValue)
        const before = new Set((e.oldValue ? JSON.parse(e.oldValue) : []).map((n) => n.id))
        // Only the notification(s) the other tab just added.
        for (const n of next) if (!before.has(n.id)) pushToast(n)
      } catch { /* ignore */ }
    }

    window.addEventListener(ADD_EVENT_NAME, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(ADD_EVENT_NAME, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  function dismiss(id) {
    setToasts((t) => t.filter((x) => x.id !== id))
  }

  if (toasts.length === 0) return null

  // Each toast: one button to open it, and a separate (sibling) dismiss
  // button, so neither is nested inside the other.
  return createPortal(
    <div className="notification-toast-stack" aria-live="polite">
      {toasts.map(({ id, notification }) => (
        <div key={id} className="notification-toast">
          <button
            type="button"
            className="notification-toast-open"
            onClick={() => { onOpen(notification); dismiss(id) }}
          >
            <NotificationIcon type={notification.type} size={20} />
            <span className="notification-toast-main">
              <span className="notification-toast-title">{TYPE_LABEL[notification.type] || 'Update'}</span>
              <span className="notification-toast-message">{notification.message}</span>
              <span className="notification-toast-time">{formatRelativeTime(notification.createdAt)}</span>
            </span>
          </button>
          <button
            type="button"
            className="notification-toast-close"
            onClick={() => dismiss(id)}
            aria-label="Dismiss notification"
          >×</button>
        </div>
      ))}
    </div>,
    document.body,
  )
}
