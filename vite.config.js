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

// Each public page is its own file (src/routes.js). In the built index.html
// a tiny script starts downloading the files of the page being opened
// (its JavaScript and CSS) right away, in parallel with the main file,
// instead of only after the main file has run.
const PAGE_MODULES = {
  '/home': 'src/pages/Home.jsx',
  '/portfolio': 'src/pages/Portfolio.jsx',
  '/packages': 'src/pages/Packages.jsx',
  '/contact': 'src/pages/Contact.jsx',
}
const routePreload = {
  name: 'perry-route-preload',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const bundle = ctx.bundle
      if (!bundle) return html
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
      const files = (chunk, out = new Set()) => {
        if (out.has(chunk.fileName) || chunk.isEntry) return out
        out.add(chunk.fileName)
        for (const css of chunk.viteMetadata?.importedCss || []) out.add(css)
        for (const name of chunk.imports) { const c = bundle[name]; if (c && c.type === 'chunk') files(c, out) }
        return out
      }
      const map = {}
      for (const [route, mod] of Object.entries(PAGE_MODULES)) {
        const chunk = chunks.find((c) => c.facadeModuleId && c.facadeModuleId.replace(/\\/g, '/').endsWith(mod))
        if (chunk) map[route] = [...files(chunk)]
      }
      const script = `<script>(function(){var m=${JSON.stringify(map)};var p=location.pathname.replace(/\\/+$/,'')||'/home';var f=m[p];if(!f)return;f.forEach(function(x){var l=document.createElement('link');if(/\\.css$/.test(x)){l.rel='preload';l.as='style'}else{l.rel='modulepreload'}l.href='/'+x;document.head.appendChild(l)})})()</script>`
      return html.replace('</head>', `${script}\n  </head>`)
    },
  },
}

// The app version (package.json) for the admin footer.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), themeBoot, routePreload],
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
