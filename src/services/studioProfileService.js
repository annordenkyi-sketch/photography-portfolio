// =========================================================================
// Studio profile — the business-level info shown across the public site
// and in receipts: name, tagline, contact details, physical address, and
// social links. Edited from Admin → Settings. Persists to localStorage.
// =========================================================================

const STORAGE_KEY = 'demo:studioProfile'
const CHANGED_EVENT = 'perry:studio-profile-updated'

export const DEFAULT_PROFILE = {
  name: 'Perry Studios',
  tagline: 'Weddings · Portraits · Events · Landscapes',
  email: 'hello@perrystudios.com',
  // DEMO placeholder, shown on the site on purpose (the site is a demo).
  // Deliberately all zeros so it can't ring a real person. Replace with the
  // studio's real number before launch.
  phone: '+233 20 000 0000',
  // WhatsApp number for the "WhatsApp" links; empty = no WhatsApp link.
  whatsapp: '',
  address: 'Accra, Ghana',
  website: 'perrystudios.com',
  // Social handles: empty until the studio's real ones are known, so no
  // link sends visitors to an account that may belong to someone else.
  // Links appear automatically once a handle is filled in.
  instagram: '',
  facebook: '',
  tiktok: '',
  youtube: '',
}

export function getProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULT_PROFILE, ...JSON.parse(raw) }
  } catch { /* fall through */ }
  return DEFAULT_PROFILE
}

export function updateProfile(patch) {
  const next = { ...getProfile(), ...patch }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: next })) } catch { /* non-browser */ }
  return next
}

export function reset() {
  try { localStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: DEFAULT_PROFILE })) } catch { /* ignore */ }
}

export const CHANGED_EVENT_NAME = CHANGED_EVENT

// The contact details the public pages show.
// - phone: always shown (for the demo this is the placeholder above).
// - email: the built-in address is a placeholder on a domain the studio
//   may not own, so it stays hidden until a real one is set.
// - whatsapp: shown only when set (WhatsApp links use this, never the phone).
export function realContact(profile) {
  const p = profile || {}
  return {
    phone: p.phone || '',
    email: p.email && p.email !== DEFAULT_PROFILE.email ? p.email : '',
    whatsapp: p.whatsapp || '',
  }
}
