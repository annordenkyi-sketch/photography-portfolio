// Photo addresses for the Portfolio (wall, photo row, viewer, prefetch).
// Unsplash's image CDN resizes on request: `sized(url, w)` asks for that
// width (and height, cropped, when given). `auto=format` lets the CDN send
// AVIF to browsers that accept it and WebP to the rest (smaller files, same
// look). Uploaded photos (blob: URLs) are used as they are.
// Results are cached: the wall and the photo row ask for the same few
// hundred addresses again on every category switch, and building one with
// URL() is slow on a phone.
const cache = new Map()
export function sized(url, w, h) {
  if (!url || !url.includes('images.unsplash.com')) return url
  const key = `${url}|${w}|${h || ''}`
  const hit = cache.get(key)
  if (hit) return hit
  const u = new URL(url)
  u.searchParams.set('w', String(w))
  if (h) u.searchParams.set('h', String(h))
  else u.searchParams.delete('h')
  u.searchParams.set('fit', 'crop')
  u.searchParams.delete('fm')
  u.searchParams.set('auto', 'format')
  u.searchParams.set('q', '80')
  const out = u.toString()
  if (cache.size > 5000) cache.clear()
  cache.set(key, out)
  return out
}

export const isResizable = (url) => Boolean(url && url.includes('images.unsplash.com'))
