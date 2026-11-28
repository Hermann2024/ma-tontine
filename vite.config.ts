import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'logo-amis-solidaires.jpg',
        'logo-amis-solidaires.svg',
        'pwa-192.png',
        'pwa-512.png',
      ],
      manifest: {
        id: '/',
        name: 'Ma Tontine',
        short_name: 'Ma Tontine',
        description:
          'Gestion de tontine — cotisations, emprunts et rappels mensuels',
        theme_color: '#1a3a2f',
        background_color: '#f4f7f5',
        display: 'standalone',
        orientation: 'any',
        lang: 'fr',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        categories: ['finance', 'productivity'],
        prefer_related_applications: false,
        icons: [
          {
            src: '/pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff2}'],
        navigateFallback: '/index.html',
        // Évite un plantage terser/workbox sur certains environnements
        mode: 'development',
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
})
