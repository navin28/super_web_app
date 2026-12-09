import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'LocalForge — Zero-Backend Developer Super-App',
        short_name: 'LocalForge',
        description:
          '100% client-side developer, vibe-coding, MCP routing, SQL/WASM, and document utilities. Zero data leaves your browser.',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Precache the lean app shell & icons; heavy WASM/BPE chunks cache on first use via runtimeCaching
        globPatterns: ['index.html', 'assets/index-*.{js,css}', '*.{svg,png,ico}'],
        globIgnores: [
          '**/duckdb-*.wasm',
          '**/o200k_base-*.js',
          '**/cl100k_base-*.js',
          '**/elk-*.js',
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallbackDenylist: [
          /^\/sw\.js$/,
          /^\/workbox-.*\.js$/,
          /^\/manifest\.webmanifest$/,
          /^\/robots\.txt$/,
          /^\/sitemap\.xml$/,
          /^\/llms\.txt$/,
          /^\/llms-full\.txt$/,
          /^\/tools\.json$/,
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/assets/') &&
              /\.(?:js|mjs|css|wasm|woff2|ttf|svg|png)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'localforge-lazy-modules',
              expiration: {
                maxEntries: 160,
                maxAgeSeconds: 60 * 60 * 24 * 60, // 60 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
