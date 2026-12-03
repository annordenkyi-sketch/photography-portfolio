import { useEffect } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Focus handling for custom dialogs (the payment drawer and the receipt):
// moves focus into the dialog when it opens, keeps Tab inside it while it's
// `active`, and returns focus to whatever was focused before when it closes.
// (Native <dialog> modals do this themselves; these two are custom panels.)
export default function useDialogFocus(ref, active = true) {
  // Remember the opener and restore it on close.
  useEffect(() => {
    const opener = document.activeElement
    return () => {
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!active || !el) return undefined
    if (!el.contains(document.activeElement)) {
      const first = el.querySelector('[data-autofocus]') || el.querySelector(FOCUSABLE) || el
      first.focus({ preventScroll: true })
    }
    function onKey(e) {
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length > 0)
      if (!items.length) { e.preventDefault(); return }
      const first = items[0]
      const last = items[items.length - 1]
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); return }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [ref, active])
}
