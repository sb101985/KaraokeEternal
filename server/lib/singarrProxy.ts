// Baylor Lab: forward /singarr/* to the Singarr service (requests, wanted list, library upkeep).
// /singarr/public/* (song requests from guests) is open; everything else requires an admin session.
import jsonWebToken from 'jsonwebtoken'
import type Koa from 'koa'
import parseCookie from './parseCookie.js'
import { Readable } from 'node:stream'

const { verify: jwtVerify } = jsonWebToken
const TARGET = (process.env.KES_SINGARR_URL || 'http://127.0.0.1:8104').replace(/\/$/, '')
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length', 'content-encoding'])

export default function singarrProxy (urlPath: string, jwtKey: string): Koa.Middleware {
  const prefix = `${urlPath}singarr`

  return async (ctx, next) => {
    const p = ctx.request.path
    if (p !== prefix && !p.startsWith(prefix + '/')) return next()
    if (p === prefix) return ctx.redirect(prefix + '/')

    const rest = p.slice(prefix.length) // starts with '/'
    if (!rest.startsWith('/public/')) {
      let isAdmin = false
      try {
        const { keToken } = parseCookie(ctx.request.header.cookie)
        const user = jwtVerify(keToken, jwtKey) as { isAdmin?: boolean, exp?: number }
        isAdmin = !!user.isAdmin && typeof user.exp === 'number'
      } catch { /* not signed in */ }
      if (!isAdmin) {
        ctx.status = 401
        ctx.body = 'Sign in as an admin to use Singarr.'
        return
      }
    }

    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(ctx.request.headers)) {
      if (!HOP.has(k) && k !== 'cookie' && typeof v === 'string') headers[k] = v
    }
    headers['x-forwarded-for'] = ctx.ip
    headers['x-forwarded-proto'] = ctx.protocol

    const hasBody = !['GET', 'HEAD'].includes(ctx.method)
    let res: Response
    try {
      res = await fetch(TARGET + rest + (ctx.request.querystring ? '?' + ctx.request.querystring : ''), {
        method: ctx.method,
        headers,
        body: hasBody ? (ctx.req as unknown as ReadableStream) : undefined,
        // @ts-expect-error: required by Node's fetch when streaming a request body
        duplex: hasBody ? 'half' : undefined,
        redirect: 'manual',
        signal: rest.startsWith('/public/ambient/') ? undefined : AbortSignal.timeout(120_000),
      })
    } catch {
      ctx.status = 502
      ctx.body = 'Singarr is not reachable.'
      return
    }

    ctx.status = res.status
    res.headers.forEach((v, k) => {
      if (!HOP.has(k)) ctx.set(k, v)
    })
    // background music streams as it's converted, so pass it along without waiting for the end
    if (res.body && /^audio\//.test(res.headers.get('content-type') ?? '')) {
      ctx.body = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream)
      return
    }
    ctx.body = Buffer.from(await res.arrayBuffer())
  }
}
