import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { proxyUnsplash } from './api/_unsplashProxy.js'
import { proxyMarket } from './api/_marketProxy.js'
import { proxyFavicon } from './api/_faviconProxy.js'
import { proxyNews } from './api/_newsProxy.js'
import { proxyMusic } from './api/_musicProxy.js'
import { proxyThemes, sendThemes } from './api/_themesProxy.js'
import { clientIp, handleCallback, handleCreator, readJsonBody } from './api/_creatorProxy.js'
import lightAppearance from './scripts/postcss-light-appearance.mjs'
import accentColors from './scripts/postcss-accent.mjs'

// Serves /api/unsplash, /api/market, /api/favicon, /api/news, /api/music, /api/themes and /api/creator during `npm run dev` with the
// same logic as the Vercel functions, reading the server-only keys (UNSPLASH_ACCESS_KEY, the
// Creator widgets' OAuth settings) from .env.
function apiDevProxy(accessKey, env) {
  return {
    name: 'api-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/unsplash', async (req, res) => {
        const query = new URL(req.url, 'http://localhost').searchParams
        const result = await proxyUnsplash(query, accessKey)
        res.writeHead(result.status, result.headers).end(result.body)
      })
      server.middlewares.use('/api/market', async (req, res) => {
        const query = new URL(req.url, 'http://localhost').searchParams
        const result = await proxyMarket(query)
        res.writeHead(result.status, result.headers).end(result.body)
      })
      server.middlewares.use('/api/favicon', async (req, res) => {
        const query = new URL(req.url, 'http://localhost').searchParams
        const result = await proxyFavicon(query)
        res.writeHead(result.status, result.headers).end(result.body)
      })
      server.middlewares.use('/api/news', async (req, res) => {
        const query = new URL(req.url, 'http://localhost').searchParams
        const result = await proxyNews(query)
        res.writeHead(result.status, result.headers).end(result.body)
      })
      server.middlewares.use('/api/music', async (req, res) => {
        const query = new URL(req.url, 'http://localhost').searchParams
        const result = await proxyMusic(query, env.JAMENDO_CLIENT_ID)
        res.writeHead(result.status, result.headers).end(result.body)
      })
      server.middlewares.use('/api/themes', async (req, res) => {
        const query = new URL(req.url, 'http://localhost').searchParams
        await sendThemes(await proxyThemes(query), res)
      })
      server.middlewares.use('/api/creator-callback', (req, res) => {
        const result = handleCallback(new URL(req.url, 'http://localhost').searchParams)
        res.writeHead(result.status, result.headers).end(result.body)
      })
      server.middlewares.use('/api/creator', async (req, res) => {
        const result = await handleCreator({
          method: req.method,
          query: new URL(req.url, 'http://localhost').searchParams,
          body: await readJsonBody(req),
          origin: req.headers.origin || '',
          ip: clientIp(req),
        }, env)
        res.writeHead(result.status, result.headers).end(result.body)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // '' prefix = load every variable, including non-VITE_ server secrets (never sent to the client).
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), apiDevProxy(env.UNSPLASH_ACCESS_KEY, env)],
    // Settings → Appearance → Light: generated from the dark CSS (scripts/postcss-light-appearance.mjs).
    css: { postcss: { plugins: [lightAppearance(), accentColors()] } },
    // UNSPLASH_APP_NAME is non-secret (attribution utm_source), so expose it to the client too.
    envPrefix: ['VITE_', 'UNSPLASH_APP_NAME'],
    server: {
      cors: true,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
        'Access-Control-Allow-Headers': 'X-Requested-With, content-type, Authorization'
      }
    }
  }
})
