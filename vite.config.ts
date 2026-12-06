import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        // precache everything, including lazily-loaded FSRS model chunks, so review works offline
        globPatterns: ['**/*.{js,css,html,png,svg,wasm}'],
      },
      manifest: {
        name: 'JLPT Cram',
        short_name: 'JLPT Cram',
        description: 'Personal JLPT revision: grammar contrasts, collocations, vocabulary',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f6f7f9',
        theme_color: '#1f2937',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/*.test.ts'] },
} as any)
