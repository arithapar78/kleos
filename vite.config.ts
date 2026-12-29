import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import configHandler from './api/config.ts'
import { devSignIn, googleSignIn, signOutRoute } from './server/authRoutes.ts'
import meHandler from './api/me.ts'
import rankHandler from './api/rank.ts'
import readPhotoHandler from './api/read-photo.ts'
import recommendHandler from './api/recommend.ts'
import scoutHandler from './api/scout.ts'
import { buddyDispatch } from './server/buddyRoutes.ts'
import summaryHandler from './api/summary.ts'
import stripeCheckoutHandler from './api/stripe/checkout.ts'
import stripePortalHandler from './api/stripe/portal.ts'
import { stripeWebhookForDev } from './server/stripeWebhook.ts'

// BASE_PATH is the folder the site is served from. It is "/" everywhere we
// host now (Vercel, local). It only needs setting if the app is ever served
// from a sub-folder, like GitHub Pages' /trophy-case/.
const base = process.env.BASE_PATH ?? '/'

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string }

// On Vercel, files in api/ become serverless functions automatically. The
// local dev and preview servers don't know about them, so this plugin wires
// the same handler in at the same URL. With no ANTHROPIC_API_KEY in
// .env.local it answers in MOCK mode.
function localApi(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), '')
  if (process.env.FORCE_MOCK_AI) {
    // The test runner sets this so a real key in .env.local (or the shell)
    // can never make a test call the real AI.
    delete process.env.ANTHROPIC_API_KEY
  } else if (env.ANTHROPIC_API_KEY) {
    process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY
  }
  for (const [key, value] of Object.entries(env)) if (key.startsWith('BUDDY_')) process.env[key] ??= value
  const handlers = {
    '/api/read-photo': readPhotoHandler,
    '/api/rank': rankHandler,
    '/api/recommend': recommendHandler,
    '/api/scout': scoutHandler,
    '/api/summary': summaryHandler,
    '/api/config': configHandler,
    '/api/me': meHandler,
    // On Vercel these three are one function, api/auth/[action].ts.
    '/api/auth/google': googleSignIn,
    '/api/auth/dev': devSignIn,
    '/api/auth/signout': signOutRoute,
    '/api/buddy': buddyDispatch, // On Vercel: api/buddy/[action].ts.
    '/api/stripe/checkout': stripeCheckoutHandler,
    '/api/stripe/portal': stripePortalHandler,
    '/api/stripe/webhook': stripeWebhookForDev, // On Vercel: api/stripe/webhook.ts.
  }
  const attach = (server: { middlewares: { use: (path: string, fn: (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => void) => void } }) => {
    for (const [path, handler] of Object.entries(handlers)) {
      server.middlewares.use(path, (req, res) => {
        void handler(req, res)
      })
    }
  }
  return { name: 'trophy-case-local-api', configureServer: attach, configurePreviewServer: attach }
}

export default defineConfig(({ mode }) => ({
  base,
  // Shown in Settings so you can tell which version a phone is running.
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Three pages: the app itself, and the privacy policy and terms, which are
  // plain HTML so they can be read from a link without the app running.
  build: {
    rollupOptions: {
      input: { main: 'index.html', privacy: 'privacy.html', terms: 'terms.html' },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    localApi(mode),
    // The service worker caches the whole app so it opens with no signal,
    // and the manifest is what lets the phone install it to the Home Screen.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Kleos',
        short_name: 'Kleos',
        description: 'Snap a photo. Save the win. Everything stays on your phone.',
        theme_color: '#e8ebf3',
        background_color: '#e8ebf3',
        display: 'standalone',
        // The app's identity to a phone that already installed it. It must
        // never change, or the phone treats this as a different app.
        id: base,
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Only ever read by sites that show link previews.
        globIgnores: ['share.png'],
      },
    }),
  ],
}))
