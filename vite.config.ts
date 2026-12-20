import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { llmsTxtPlugin } from './scripts/viteLlmsTxtPlugin.ts'

const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://generativelanguage.googleapis.com https://api.github.com; object-src 'none'; base-uri 'none'; form-action 'self';"

const productionCspPlugin = (): Plugin => ({
  name: 'production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const next = html.replace(
      /<meta\s+http-equiv="Content-Security-Policy"\s+content="[^"]*"\s*\/>/i,
      `<meta http-equiv="Content-Security-Policy" content="${PROD_CSP}" />`,
    )
    if (next === html) {
      throw new Error('productionCspPlugin: failed to replace Content-Security-Policy meta tag')
    }
    return next
  },
})

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react({ compiler: true }),
    tailwindcss(),
    llmsTxtPlugin(),
    productionCspPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: {
        maximumFileSizeToCacheInBytes: 5000000,
        navigateFallbackDenylist: [/^\/llms(-full)?\.txt$/],
        // Defer heavy lazy chart/WebGL/markdown chunks to runtime CacheFirst caching
        globIgnores: [
          '**/assets/echarts-*.js',
          '**/assets/ogl-*.js',
          '**/assets/DarkVeil-*.js',
          '**/assets/react-markdown-*.js',
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(?:echarts|ogl|DarkVeil|react-markdown)-.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-vendor-chunks',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      manifest: {
        name: 'MyHealth',
        short_name: 'MyHealth',
        description: 'A simple health tracking app',
        theme_color: '#111111',
        background_color: '#111111',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/echarts/') ||
            id.includes('node_modules/zrender/') ||
            id.includes('node_modules/echarts-for-react/')
          ) {
            return 'echarts'
          }
          if (id.includes('node_modules/ogl/')) {
            return 'ogl'
          }
        },
      },
    },
  },
})
