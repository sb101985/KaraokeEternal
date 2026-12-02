// Baylor Lab: compress text responses (the app's JS was going out uncompressed) and let browsers keep
// the fingerprinted build files instead of re-checking them on every visit
import zlib from 'node:zlib'
import { promisify } from 'node:util'
import type Koa from 'koa'

const brotli = promisify(zlib.brotliCompress)
const gzip = promisify(zlib.gzip)

const COMPRESSIBLE = /^(text\/|application\/(javascript|json|manifest\+json|xml)|image\/svg\+xml)/
const FINGERPRINTED = /\.[0-9a-f]{16,}\.(js|css|woff2?)$|\/[0-9a-f]{16,}\.(woff2?|png|svg)$/
const MIN_BYTES = 1024
const cache = new Map<string, { br: Buffer, gz: Buffer }>() // fingerprinted files never change

const readBody = async (body: unknown): Promise<Buffer | null> => {
  if (Buffer.isBuffer(body)) return body
  if (typeof body === 'string') return Buffer.from(body)
  if (body && typeof (body as NodeJS.ReadableStream).pipe === 'function') {
    const chunks: Buffer[] = []
    for await (const c of body as AsyncIterable<Buffer>) chunks.push(Buffer.from(c))
    return Buffer.concat(chunks)
  }
  if (body && typeof body === 'object') return Buffer.from(JSON.stringify(body))
  return null
}

export default function compressAndCache (urlPath: string): Koa.Middleware {
  return async (ctx, next) => {
    await next()

    const path = ctx.path
    if (ctx.status === 200 && ctx.method === 'GET') {
      if (FINGERPRINTED.test(path)) ctx.set('Cache-Control', 'public, max-age=31536000, immutable')
      else if (path.startsWith(`${urlPath}assets/`)) ctx.set('Cache-Control', 'public, max-age=86400')
      else if (/\.html?$/.test(path) || ctx.type === 'text/html') ctx.set('Cache-Control', 'no-cache')
    }

    if (ctx.status !== 200 || ctx.body == null || ctx.response.get('Content-Encoding')) return
    if (!COMPRESSIBLE.test(ctx.type || '')) return
    if (ctx.method === 'HEAD') return
    const accept = ctx.acceptsEncodings('br', 'gzip', 'identity')
    if (accept !== 'br' && accept !== 'gzip') return

    const key = FINGERPRINTED.test(path) ? path : null
    let entry = key ? cache.get(key) : undefined
    if (!entry) {
      const buf = await readBody(ctx.body)
      if (!buf || buf.length < MIN_BYTES) {
        if (buf) ctx.body = buf
        return
      }
      const isStatic = !!key
      const [br, gz] = await Promise.all([
        accept === 'br' || isStatic
          ? brotli(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: isStatic ? 11 : 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } })
          : Promise.resolve(Buffer.alloc(0)),
        accept === 'gzip' || isStatic ? gzip(buf, { level: isStatic ? 9 : 6 }) : Promise.resolve(Buffer.alloc(0)),
      ])
      entry = { br, gz }
      if (key) cache.set(key, entry)
    }

    ctx.vary('Accept-Encoding')
    ctx.set('Content-Encoding', accept)
    ctx.remove('Content-Length')
    ctx.body = accept === 'br' ? entry.br : entry.gz
  }
}
