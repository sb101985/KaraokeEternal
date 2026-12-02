// Baylor Lab: installable app — web app manifest and a minimal service worker
import type Koa from 'koa'
import fs from 'fs'
import path from 'path'

const SW = `// Baylor Lab Karaoke service worker: installable app, and quick to open on a weak connection.
// The page and its build files are kept on the device; the library, queue and player stay live.
const SHELL = 'blk-shell-v2'
const STATIC = 'blk-static-v2'
const scope = new URL(self.registration.scope).pathname
const HASHED = /\\.[0-9a-f]{16,}\\.(js|css)$|\\/[0-9a-f]{16,}\\.(woff2?|png|svg)$/

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== STATIC) await caches.delete(k)
  // old builds' files: keep the newest few dozen
  const c = await caches.open(STATIC)
  const keys = await c.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - 80))) await c.delete(k)
  await self.clients.claim()
})()))

const offline = () => new Response(
  '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Baylor Lab Karaoke</title>'
  + '<body style="margin:0;display:grid;place-items:center;height:100vh;background:#0a0f1c;color:#c7d2e6;font:16px system-ui">'
  + '<div style="text-align:center"><h2 style="color:#91affb">Can\\u2019t reach Baylor Lab Karaoke</h2>'
  + '<p>Check your connection, then <a style="color:#7dd3fc" href="">try again</a>.</p></div>',
  { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
)

// pages: the network if it answers within a few seconds, otherwise the copy from last time
// (also when the server or a proxy in front of it is down and answers with an error page)
async function page (req, event) {
  const cache = await caches.open(SHELL)
  const saved = await cache.match(scope)
  const net = fetch(req).then((res) => {
    if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
      cache.put(scope, res.clone())
      return res
    }
    if (res.status >= 500 && saved) return saved
    return res
  })
  event.waitUntil(net.catch(() => {}))
  if (!saved) return net.catch(offline)
  const slow = new Promise(resolve => setTimeout(() => resolve(saved), 3500))
  return Promise.race([net.catch(() => saved), slow])
}

// build files never change once named, and the backdrop/icons rarely: keep them
async function kept (req) {
  const cache = await caches.open(STATIC)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok && res.status === 200) cache.put(req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || !url.pathname.startsWith(scope)) return
  const p = url.pathname.slice(scope.length)
  if (req.mode === 'navigate') {
    if (/^(api|socket\\.io|singarr)\\//.test(p)) return
    e.respondWith(page(req, e))
    return
  }
  if (req.headers.has('range')) return
  if (HASHED.test(url.pathname) || p.startsWith('assets/') || url.pathname.startsWith('/viper-glass/')) {
    e.respondWith(kept(req))
  }
})
`

export default function pwa (urlPath: string, assetsDir?: string): Koa.Middleware {
  const manifest = JSON.stringify({
    name: 'Baylor Lab Karaoke',
    short_name: 'Karaoke',
    description: 'Queue up songs, see who’s singing next and run the show.',
    id: urlPath,
    start_url: `${urlPath}library`,
    scope: urlPath,
    display: 'standalone',
    background_color: '#0a0f1c',
    theme_color: '#0a0f1c',
    icons: [
      { src: `${urlPath}assets/pwa-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${urlPath}assets/pwa-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${urlPath}assets/pwa-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Library', url: `${urlPath}library` },
      { name: 'Settings', url: `${urlPath}account` },
      { name: 'Player', url: `${urlPath}player` },
    ],
  })

  return async (ctx, next) => {
    if (ctx.method !== 'GET') return next()
    if (ctx.path === `${urlPath}manifest.webmanifest`) {
      ctx.type = 'application/manifest+json'
      ctx.set('Cache-Control', 'public, max-age=3600')
      ctx.body = manifest
      return
    }
    // iPhones and iPads look here for the Home Screen icon when a page doesn't say (and some apps always do)
    if (assetsDir && (ctx.path === `${urlPath}apple-touch-icon.png` || ctx.path === `${urlPath}apple-touch-icon-precomposed.png`)) {
      ctx.type = 'image/png'
      ctx.set('Cache-Control', 'public, max-age=86400')
      ctx.body = fs.createReadStream(path.join(assetsDir, 'apple-touch-icon.png'))
      return
    }
    if (ctx.path === `${urlPath}sw.js`) {
      ctx.type = 'application/javascript'
      ctx.set('Cache-Control', 'no-cache')
      ctx.set('Service-Worker-Allowed', urlPath)
      ctx.body = SW
      return
    }
    return next()
  }
}
