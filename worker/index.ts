import { services } from './services'
import { failure, json, type Env, type Services } from './env'
import { emailOrder } from './email'
import { submit } from './orders'
import { notify } from './notifications'
import { queue } from './staff'

// Built files carry a content hash in the name, so a copy never goes out of date.
const hashed = /^\/assets\/[\w-]+-[\w-]{8}\.(js|css|woff2)$/

const local = new Set(['localhost', '127.0.0.1', '[::1]'])

export async function handle(req: Request, env: Env, ctx: ExecutionContext, adapters?: Services) {
  try {
    const url = new URL(req.url),
      path = url.pathname,
      method = req.method
    // One public address: encrypted and without www. Local addresses have no certificate.
    const www = url.hostname.startsWith('www.')
    if (www || (url.protocol === 'http:' && !local.has(url.hostname))) {
      url.protocol = 'https:'
      if (www) url.hostname = url.hostname.slice(4)
      return new Response(null, {
        status: 308,
        headers: { Location: url.href, 'Cache-Control': 'no-store' },
      })
    }
    const internal =
      path === '/staff' ||
      path.startsWith('/staff/') ||
      path === '/api/staff' ||
      path.startsWith('/api/staff/')
    const api = path === '/api' || path.startsWith('/api/')
    const service = adapters ?? services(env)
    const { store, authorize, send } = service
    if (!store.demo && url.origin !== env.PUBLIC_ORIGIN) return failure('forbidden', 403)
    if (method !== 'GET' && method !== 'HEAD' && req.headers.get('Origin') !== url.origin)
      return failure('origin', 403)
    if (internal) {
      const actor = await authorize(req)
      if (!actor)
        return api
          ? failure('unauthorized', 401)
          : new Response('Staff access required', {
              status: 401,
              headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
            })
      if (api) return await queue(req, env.DB, actor)
    }
    if (api) {
      if (path === '/api/catalog' && method === 'GET')
        return json({ ...store, mode: store.demo ? 'demo' : 'live' })
      if (path === '/api/health' && method === 'GET') {
        if (!store.demo) await env.DB.prepare('SELECT version FROM order_requests LIMIT 1').run()
        return json({ ready: true, mode: store.demo ? 'demo' : 'live' })
      }
      if (path === '/api/order-requests' && method === 'POST') {
        const response = await submit(req, env.DB, store)
        if (response.status === 201) ctx.waitUntil(notify(env.DB, send, 1).catch(() => {}))
        return response
      }
      if (path === '/api/email-orders' && method === 'POST') return await emailOrder(req, env, store)
      return failure('not_found', 404)
    }
    if (!['GET', 'HEAD'].includes(method)) return failure('method', 405)
    const isAsset = path.startsWith('/assets/') || path === '/favicon.svg' || path === '/robots.txt'
    // Deliver a byte-identical mobile model without changing the public GLB URL.
    if (path.endsWith('.glb') && isAsset && /\bbr\b/.test(req.headers.get('Accept-Encoding') || '')) {
      const compressed = await env.ASSETS.fetch(new Request(new URL(path + '.br', url), { method }))
      if (compressed.ok)
        return new Response(compressed.body, {
          encodeBody: 'manual',
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Content-Encoding': 'br',
            Vary: 'Accept-Encoding',
            'Cache-Control': 'public, max-age=86400',
            'X-Robots-Tag': 'noindex',
          },
        })
    }
    const result = await env.ASSETS.fetch(
      isAsset ? req : new Request(new URL('/index.html', url), { method }),
    )
    const known =
      isAsset || internal || /^\/(shop|privacy|delivery-returns|order\/[a-z\d-]+)?$/.test(path)
    const res = new Response(result.body, {
      headers: result.headers,
      status: known ? result.status : 404,
    })
    res.headers.set('X-Content-Type-Options', 'nosniff')
    res.headers.set('Referrer-Policy', 'no-referrer')
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    )
    if (!isAsset) res.headers.set('Cache-Control', 'private, no-store')
    else if (result.ok)
      res.headers.set(
        'Cache-Control',
        hashed.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
      )
    return res
  } catch {
    return failure('unavailable', 503)
  }
}
export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => handle(req, env, ctx),
  async scheduled(_event: ScheduledController, env: Env) {
    const s = services(env)
    if (!s.store.demo) await notify(env.DB, s.send)
  },
}
