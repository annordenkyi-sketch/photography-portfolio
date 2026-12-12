import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { THEME_CONFIG, computeAuto, fakeNow, bootTheme } from './src/theme/themeSchedule.js'

// Inline the theme boot (src/theme/themeSchedule.js) into index.html so the
// light / dark theme is set before the page paints, from one source.
const themeBoot = {
  name: 'perry-theme-boot',
  transformIndexHtml(html) {
    const script = `<script>(${bootTheme})(${JSON.stringify(THEME_CONFIG)}, ${computeAuto}, ${fakeNow})</script>`
    return html.replace('<!-- THEME_BOOT -->', script)
  },
}

// The app version (package.json) for the admin footer.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), themeBoot],
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
  server: {
    port: 5180,
    strictPort: true,
  },
  preview: {
    port: 5180,
    strictPort: true,
  },
})
