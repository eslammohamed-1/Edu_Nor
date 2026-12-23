import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'
import { dirname, join } from 'node:path'

const appDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(appDir, '..')
const buildBase = process.env.VITE_BASE_PATH ?? '/Edu_Nor/'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
      workbox: {
        globIgnores: ['**/curriculum-*.js'],
        navigateFallbackDenylist: [/^\/api\//]
      },
      manifest: {
        name: 'إديو نور',
        short_name: 'إديو نور',
        description: 'منصة بنك الأسئلة والتدريب الذكي للطلاب',
        lang: 'ar',
        dir: 'rtl',
        theme_color: '#2457C5',
        background_color: '#FFFFFF',
        display: 'standalone',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ],
  base: command === 'build' ? buildBase : '/',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@questionBank': join(repoRoot, 'data/question-bank')
    }
  },
  server: {
    fs: {
      allow: [appDir, repoRoot]
    }
  }
}))
