// In-browser image processing: resize + encode to WebP so uploads stay
// small enough for IndexedDB and fast on the public site.

export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_BYTES = 10 * 1024 * 1024 // 10 MB

export function validateFile(file) {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error(`${file.name}: only JPG, PNG, or WebP accepted.`)
  }
  if (file.size > MAX_BYTES) {
    throw new Error(`${file.name}: file is larger than 10 MB.`)
  }
}

// Portfolio uploads: the full photo fits within 2000 px on its long edge
// (quality 0.8) and a small thumbnail within 600 px (what the wall and the
// photo row show; the full file is only read for the viewer). Callers may
// pass `maxWidth` instead of `maxEdge` to limit the width only (website
// image slots).
export async function processImage(file, {
  maxEdge = 2000,
  maxWidth,
  thumbEdge = 600,
  quality = 0.8,
  thumbQuality = 0.75,
} = {}) {
  validateFile(file)
  const img = await loadImage(file)
  const fullBlob = await resizeAndEncode(img, maxWidth ? { maxWidth, quality } : { maxEdge, quality })
  const thumbBlob = await resizeAndEncode(img, { maxEdge: thumbEdge, quality: thumbQuality })
  return { fullBlob, thumbBlob, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight }
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { resolve(img); /* keep URL alive briefly */ setTimeout(() => URL.revokeObjectURL(url), 0) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read the image file.')) }
    img.src = url
  })
}

async function resizeAndEncode(img, { maxWidth, maxEdge, quality }) {
  const scale = maxEdge
    ? Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight))
    : Math.min(1, maxWidth / img.naturalWidth)
  const w = Math.round(img.naturalWidth * scale)
  const h = Math.round(img.naturalHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  // Decent downscale quality on most browsers
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed.'))),
      'image/webp',
      quality,
    )
  })
}
