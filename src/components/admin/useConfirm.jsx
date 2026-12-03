import { useCallback, useRef, useState } from 'react'
import AdminModal from './AdminModal.jsx'

// A styled "Are you sure?" dialog for destructive actions, replacing the
// browser's grey confirm() box.
//
//   const [confirmDialog, confirm] = useConfirm()
//   if (!(await confirm({ title: 'Delete this photo?', confirmLabel: 'Delete', danger: true }))) return
//   …and render {confirmDialog} somewhere in the component.
export default function useConfirm() {
  const [request, setRequest] = useState(null) // { title, message, confirmLabel, cancelLabel, danger }
  const resolver = useRef(null)

  const confirm = useCallback((options) => new Promise((resolve) => {
    resolver.current = resolve
    setRequest(options)
  }), [])

  function finish(answer) {
    resolver.current?.(answer)
    resolver.current = null
    setRequest(null)
  }

  const dialog = request && (
    <AdminModal onClose={() => finish(false)} labelledBy="confirm-title" describedBy="confirm-message">
      <div className="admin-modal-panel admin-confirm">
        <h2 id="confirm-title" className="admin-confirm-title">{request.title}</h2>
        {request.message && <p id="confirm-message" className="admin-confirm-message">{request.message}</p>}
        <div className="admin-modal-actions">
          <button type="button" className="btn btn-secondary" onClick={() => finish(false)} autoFocus>
            {request.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            className={`btn ${request.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => finish(true)}
          >
            {request.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </AdminModal>
  )

  return [dialog, confirm]
}
