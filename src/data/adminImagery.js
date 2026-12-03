// Admin-area imagery: the photo beside the login form and the Dashboard
// welcome banner. Both are photos from the studio's Portfolio (seed_22
// "Graduates in kente stoles" and seed_6 "Beach silhouette at sunset"),
// served from Unsplash's CDN as cropped WebP. Credited with the rest of the
// Portfolio photos in src/assets/home/CREDITS.md.

const unsplash = (id, w, h) => `https://images.unsplash.com/${id}?w=${w}&h=${h}&q=78&fm=webp&auto=format&fit=crop`

// Beside the login form (decorative).
export const LOGIN_IMAGE = { src: unsplash('photo-1692883702706-a50fc21da44f', 1200, 1500) }

// Dashboard welcome banner (decorative, text sits on the darker left side).
export const DASHBOARD_WELCOME_IMAGE = {
  src: unsplash('photo-1623610641251-a3252bea79f6', 1920, 600),
  alt: '',
}
