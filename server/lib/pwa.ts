// Baylor Lab: installable app — web app manifest and a minimal service worker
import type Koa from 'koa'
import fs from 'fs'
import path from 'path'

const SW = `// Baylor Lab Karaoke: lets browsers install the site as an app. Everything still comes from the
// network (the library and queue are live), with an offline notice if the server can't be reached.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Baylor Lab Karaoke</title>'
    + '<body style="margin:0;display:grid;place-items:center;height:100vh;background:#0a0f1c;color:#c7d2e6;font:16px system-ui">'
    + '<div style="text-align:center"><h2 style="color:#91affb">Can\\u2019t reach Baylor Lab Karaoke</h2>'
    + '<p>Check your connection, then <a style="color:#7dd3fc" href="">try again</a>.</p></div>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )))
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
