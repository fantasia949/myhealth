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
        navigateFallbackDenylist: [/^\/llms(-full)?\.txt(?:\?|$)/],
        // Precache only the offline app shell; defer heavy lazy chart/WebGL/markdown/feature chunks
        // to runtime CacheFirst caching (icons/manifest are added once via includeAssets & manifest config).
        globPatterns: [
          'index.html',
          'assets/index-*.css',
          'registerSW.js',
          'assets/{index,vendor-react,tanstack-table,headlessui,data,rolldown-runtime,fetchTimeout,askAI,stats,format,dataAtom}-*.js',
        ],
        globIgnores: ['**/sw.js', '**/workbox-*.js'],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && url.pathname.startsWith('/assets/') && url.pathname.endsWith('.js'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-app-chunks-v1',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 14,
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [200],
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
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules\/(?:react|react-dom|scheduler)\//,
              priority: 30,
            },
            {
              name: 'echarts',
              test: /node_modules\/(?:echarts|zrender|echarts-for-react)\//,
              priority: 20,
              includeDependenciesRecursively: false,
            },
            {
              name: 'ogl',
              test: /node_modules\/ogl\//,
              priority: 20,
              includeDependenciesRecursively: false,
            },
            {
              name: 'tanstack-table',
              test: /node_modules\/@tanstack\//,
              priority: 15,
              includeDependenciesRecursively: false,
            },
            {
              name: 'headlessui',
              test: /node_modules\/@headlessui\//,
              priority: 15,
              includeDependenciesRecursively: false,
            },
            {
              name: 'data',
              test: /\/src\/data\//,
              priority: 10,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
})
