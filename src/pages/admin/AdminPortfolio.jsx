import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import * as portfolio from '../../services/portfolioService.js'
import { CATEGORY_LABELS } from '../../data/portfolioCategories.js'
import { ALLOWED_TYPES } from '../../utils/imageProcessing.js'
import AdminWebsiteImages from './AdminWebsiteImages.jsx'
import useToast from '../../components/admin/useToast.jsx'
import useConfirm from '../../components/admin/useConfirm.jsx'
import { formatRelativeTime } from '../../utils/formatRelativeTime.js'
import * as demoTour from '../../services/demoTour.js'

export default function AdminPortfolio() {
  const location = useLocation()
  const isWebsiteImages = location.pathname.endsWith('/website-images')
  return (
    <PortfolioShell>
      {isWebsiteImages ? <AdminWebsiteImages /> : <PortfolioManager />}
    </PortfolioShell>
  )
}

function PortfolioShell({ children }) {
  return (
    <div className="admin-portfolio-page">
      <header className="admin-page-heading">
        <div>
          <h1>Portfolio</h1>
          <p>Manage every image on the public site.</p>
        </div>
      </header>
      <nav className="portfolio-subnav" aria-label="Portfolio sections">
        <NavLink to="/admin/portfolio" end className="portfolio-subnav-link">
          Portfolio photos
        </NavLink>
        <NavLink to="/admin/portfolio/website-images" className="portfolio-subnav-link">
          Website images
        </NavLink>
      </nav>
      {children}
    </div>
  )
}

/* ======================================================================
   Portfolio manager — upload, categorise, feature, hide, delete, reorder
   ====================================================================== */

function PortfolioManager() {
  const [photos, setPhotos] = useState(() => portfolio.listPhotoMeta())
  const [categories, setCategories] = useState(() => portfolio.getCategories())
  const [activeCat, setActiveCat] = useState('All')
  const [thumbUrls, setThumbUrls] = useState({}) // id -> object URL
  const [pending, setPending] = useState([]) // [{ name, status, error }]
  const [draggingId, setDraggingId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [showAddCat, setShowAddCat] = useState(false)
  const [newCat, setNewCat] = useState('')
  const [busyId, setBusyId] = useState(null) // photo being replaced
  const [toast, showToast] = useToast()
  const [confirmDialog, confirm] = useConfirm()
  const fileInputRef = useRef(null)
  const replaceInputRef = useRef(null)
  const replaceTarget = useRef(null)

  // Thumbnails: uploaded photos' images come from browser storage as object
  // URLs. Keep each one (keyed by photo + version) until that photo is
  // replaced or deleted, so the grid doesn't re-read or flicker on every
  // action. Built-in photos use their web address directly.
  const thumbCache = useRef(new Map()) // `${id}:${version}` -> url
  useEffect(() => {
    let cancelled = false
    const cache = thumbCache.current
    async function run() {
      const keep = new Set()
      const next = {}
      for (const p of photos) {
        if (p.thumbSrc) { next[p.id] = p.thumbSrc; continue }
        const key = `${p.id}:${p.updatedAt || p.uploadedAt || ''}`
        keep.add(key)
        if (!cache.has(key)) {
          const url = await portfolio.resolveThumbUrl(p)
          if (cancelled) { if (url) URL.revokeObjectURL(url); return }
          if (url) cache.set(key, url)
        }
        if (cache.has(key)) next[p.id] = cache.get(key)
      }
      // Free URLs for photos that were deleted or replaced.
      for (const [key, url] of cache) {
        if (!keep.has(key)) { URL.revokeObjectURL(url); cache.delete(key) }
      }
      if (!cancelled) setThumbUrls(next)
    }
    run()
    return () => { cancelled = true }
  }, [photos])

  // Release every object URL when leaving the page.
  useEffect(() => {
    const cache = thumbCache.current
    return () => {
      for (const url of cache.values()) URL.revokeObjectURL(url)
      cache.clear()
    }
  }, [])

  const visiblePhotos = useMemo(() => {
    const filtered = activeCat === 'All' ? photos : photos.filter((p) => p.category === activeCat)
    return filtered.slice().sort((a, b) => a.order - b.order)
  }, [photos, activeCat])

  function refresh() {
    setPhotos(portfolio.listPhotoMeta())
    setCategories(portfolio.getCategories())
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList)
    if (files.length === 0) return
    const assignCat = activeCat === 'All' ? (categories[0] || CATEGORY_LABELS[0]) : activeCat

    setPending(files.map((f) => ({ name: f.name, status: 'processing', error: null })))
    let uploaded = 0
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      try {
        // uploadPhoto checks the type and size (processImage → validateFile).
        await portfolio.uploadPhoto(file, { category: assignCat })
        uploaded += 1
        setPending((p) => p.map((row, idx) => (idx === i ? { ...row, status: 'done' } : row)))
      } catch (err) {
        setPending((p) => p.map((row, idx) => (idx === i ? { ...row, status: 'error', error: err.message } : row)))
      }
    }
    refresh()
    if (uploaded > 0) demoTour.markDone('upload')
    const failed = files.length - uploaded
    // Clear the progress rows after a moment (longer when there are errors to read).
    window.setTimeout(() => setPending([]), failed ? 6000 : 2500)
    showToast(
      failed === 0
        ? `${uploaded} photo${uploaded === 1 ? '' : 's'} uploaded.`
        : uploaded === 0
          ? 'Upload failed. See the message above.'
          : `${uploaded} of ${files.length} photos uploaded. See the messages above.`,
    )
  }

  function handleFileInput(e) {
    handleFiles(e.target.files)
    e.target.value = ''
  }

  function handleDrop(e) {
    e.preventDefault()
    handleFiles(e.dataTransfer.files)
  }

  function handleDragOver(e) {
    e.preventDefault()
  }

  function handleToggleFeatured(id) {
    portfolio.toggleFeatured(id)
    refresh()
  }
  function handleToggleHidden(id) {
    portfolio.toggleHidden(id)
    refresh()
  }
  async function handleDelete(photo) {
    const ok = await confirm({
      title: 'Delete this photo?',
      message: `“${photo.title || 'Untitled'}” is removed from the portfolio and the public site. Reset demo data brings the built-in photos back.`,
      confirmLabel: 'Delete photo',
      danger: true,
    })
    if (!ok) return
    await portfolio.deletePhoto(photo.id)
    refresh()
    showToast('Photo deleted.')
  }

  // Replace: pick a new file for an existing photo (keeps its details).
  function startReplace(id) {
    replaceTarget.current = id
    replaceInputRef.current?.click()
  }
  async function handleReplaceFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const id = replaceTarget.current
    if (!file || !id) return
    setBusyId(id)
    try {
      await portfolio.replacePhoto(id, file)
      refresh()
      showToast('Photo replaced.')
    } catch (err) {
      showToast(err.message || 'The photo couldn’t be replaced.')
    } finally {
      setBusyId(null)
    }
  }

  // Move a photo one place earlier/later (the keyboard and touch
  // alternative to dragging).
  function movePhoto(id, delta) {
    const ids = visiblePhotos.map((p) => p.id)
    const from = ids.indexOf(id)
    const to = from + delta
    if (from < 0 || to < 0 || to >= ids.length) return
    ids.splice(from, 1)
    ids.splice(to, 0, id)
    portfolio.reorderPhotos([...ids, ...photos.map((p) => p.id).filter((x) => !ids.includes(x))])
    refresh()
    showToast(delta < 0 ? 'Moved earlier.' : 'Moved later.')
  }

  function handleSaveEdit(id, patch) {
    portfolio.updatePhoto(id, patch)
    setEditingId(null)
    refresh()
    showToast('Photo updated.')
  }

  function handleAddCategory(e) {
    e.preventDefault()
    try {
      portfolio.addCategory(newCat)
      setNewCat('')
      setShowAddCat(false)
      refresh()
      showToast('Category added.')
    } catch (err) { showToast(err.message) }
  }

  // --- Drag reorder (within current filter) ---
  function onDragStart(id) { setDraggingId(id) }
  function onDragOverCard(e) { e.preventDefault() }
  function onDropOnCard(e, targetId) {
    e.preventDefault()
    if (!draggingId || draggingId === targetId) { setDraggingId(null); return }
    const ids = visiblePhotos.map((p) => p.id)
    const fromIdx = ids.indexOf(draggingId)
    const toIdx = ids.indexOf(targetId)
    if (fromIdx === -1 || toIdx === -1) { setDraggingId(null); return }
    const next = ids.slice()
    next.splice(fromIdx, 1)
    next.splice(toIdx, 0, draggingId)
    // Reorder the entire list: visible photos take the new order; invisibles stay after
    const fullIds = [...next, ...photos.map((p) => p.id).filter((id) => !next.includes(id))]
    portfolio.reorderPhotos(fullIds)
    setDraggingId(null)
    refresh()
    showToast('Order updated.')
  }

  return (
    <>
      <div
        className="portfolio-dropzone"
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <div className="portfolio-dropzone-icon" aria-hidden="true">⇪</div>
        <p className="portfolio-dropzone-title">Drop photos here or click to upload</p>
        <p className="portfolio-dropzone-help">
          JPG, PNG, or WebP. Max 10 MB each. Resized to 1920 px and stored in your browser.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept={ALLOWED_TYPES.join(',')}
          multiple
          onChange={handleFileInput}
          className="portfolio-file-input"
          aria-label="Upload photos"
        />
        <button type="button" className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
          Upload photos
        </button>
        <input
          ref={replaceInputRef}
          type="file"
          accept={ALLOWED_TYPES.join(',')}
          onChange={handleReplaceFile}
          className="portfolio-file-input"
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>

      {pending.length > 0 && (
        <ul className="portfolio-progress">
          {pending.map((row, i) => (
            <li key={i} className={`portfolio-progress-row portfolio-progress-row--${row.status}`}>
              <span className="portfolio-progress-name">{row.name}</span>
              <span className="portfolio-progress-state">
                {row.status === 'processing' && 'Processing…'}
                {row.status === 'done' && 'Ready'}
                {row.status === 'error' && (row.error || 'Failed')}
              </span>
            </li>
          ))}
        </ul>
      )}

      <nav className="portfolio-tabs" aria-label="Filter by category">
        <button
          type="button"
          className={`portfolio-tab${activeCat === 'All' ? ' is-active' : ''}`}
          onClick={() => setActiveCat('All')}
        >All <span className="portfolio-tab-count">{photos.length}</span></button>
        {categories.map((cat) => {
          const n = photos.filter((p) => p.category === cat).length
          return (
            <button
              key={cat}
              type="button"
              className={`portfolio-tab${activeCat === cat ? ' is-active' : ''}`}
              onClick={() => setActiveCat(cat)}
            >{cat} <span className="portfolio-tab-count">{n}</span></button>
          )
        })}
        {!showAddCat ? (
          <button type="button" className="portfolio-tab portfolio-tab--add" onClick={() => setShowAddCat(true)}>+ Add category</button>
        ) : (
          <form className="portfolio-cat-form" onSubmit={handleAddCategory}>
            <input
              autoFocus
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="Category name"
              aria-label="New category name"
            />
            <button type="submit" className="portfolio-cat-form-add">Add</button>
            <button type="button" className="portfolio-cat-form-cancel" onClick={() => { setShowAddCat(false); setNewCat('') }}>×</button>
          </form>
        )}
      </nav>

      {visiblePhotos.length === 0 ? (
        <p className="admin-empty">No photos in this category yet. Upload some above.</p>
      ) : (
        <ul className="portfolio-grid">
          {visiblePhotos.map((p, index) => (
            <li
              key={p.id}
              className={`portfolio-card${p.hidden ? ' is-hidden' : ''}${draggingId === p.id ? ' is-dragging' : ''}`}
              draggable
              onDragStart={() => onDragStart(p.id)}
              onDragOver={onDragOverCard}
              onDrop={(e) => onDropOnCard(e, p.id)}
            >
              <div className="portfolio-card-media">
                {thumbUrls[p.id] ? (
                  <img src={thumbUrls[p.id]} alt={p.title || ''} loading="lazy" />
                ) : (
                  <div className="portfolio-card-placeholder" aria-hidden="true">…</div>
                )}
                <button
                  type="button"
                  className={`portfolio-star${p.featured ? ' is-on' : ''}`}
                  onClick={() => handleToggleFeatured(p.id)}
                  aria-label={p.featured ? 'Unfeature photo' : 'Feature photo on homepage'}
                  title={p.featured ? 'Featured on homepage' : 'Feature on homepage'}
                >★</button>
              </div>

              {editingId === p.id ? (
                <PhotoEditForm photo={p} categories={categories} onSave={(patch) => handleSaveEdit(p.id, patch)} onCancel={() => setEditingId(null)} />
              ) : (
                <div className="portfolio-card-body">
                  <div className="portfolio-card-head">
                    <strong className="portfolio-card-title">{p.title || 'Untitled'}</strong>
                    <span className="portfolio-card-cat">{p.category}</span>
                  </div>
                  {p.caption && <p className="portfolio-card-caption">{p.caption}</p>}
                  <div className="portfolio-card-actions">
                    <button type="button" className="portfolio-card-link" onClick={() => setEditingId(p.id)}>Edit</button>
                    <button type="button" className="portfolio-card-link" onClick={() => startReplace(p.id)} disabled={busyId === p.id}>
                      {busyId === p.id ? 'Replacing…' : 'Replace'}
                    </button>
                    <button type="button" className="portfolio-card-link" onClick={() => handleToggleHidden(p.id)}>
                      {p.hidden ? 'Show' : 'Hide'}
                    </button>
                    <button type="button" className="portfolio-card-link portfolio-card-link--danger" onClick={() => handleDelete(p)}>Delete</button>
                  </div>
                  <div className="portfolio-card-move" role="group" aria-label={`Order of ${p.title || 'this photo'}`}>
                    <button type="button" onClick={() => movePhoto(p.id, -1)} disabled={index === 0} aria-label="Move earlier" title="Move earlier">←</button>
                    <button type="button" onClick={() => movePhoto(p.id, 1)} disabled={index === visiblePhotos.length - 1} aria-label="Move later" title="Move later">→</button>
                  </div>
                  {(p.updatedAt || p.uploadedAt) && <p className="portfolio-card-meta">{p.updatedAt ? 'Replaced' : 'Uploaded'} {formatRelativeTime(p.updatedAt || p.uploadedAt)}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {confirmDialog}
      {toast}
    </>
  )
}

function PhotoEditForm({ photo, categories, onSave, onCancel }) {
  const [title, setTitle] = useState(photo.title || '')
  const [caption, setCaption] = useState(photo.caption || '')
  const [category, setCategory] = useState(photo.category || categories[0] || CATEGORY_LABELS[0])

  function handleSubmit(e) {
    e.preventDefault()
    onSave({ title: title.trim(), caption: caption.trim(), category })
  }

  return (
    <form className="portfolio-card-body portfolio-edit-form" onSubmit={handleSubmit}>
      <label className="portfolio-edit-field">
        <span>Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="portfolio-edit-field">
        <span>Caption</span>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <label className="portfolio-edit-field">
        <span>Category</span>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <div className="portfolio-edit-actions">
        <button type="button" className="btn btn-secondary portfolio-edit-cancel" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary">Save</button>
      </div>
    </form>
  )
}
