import { Hono } from 'hono'
import { ZodError } from 'zod'
import { MutationError } from '../../shared/errors'
import { OrderError } from '../../modules/orders/domain/types'
import { authenticateOwner } from '../../modules/identity/application/owner'
import { bootstrap, type Security } from '../bootstrap'
import type { Bindings } from '../infrastructure/bindings'
import { adminApi } from './admin'
import { asset } from './assets'
import type { HttpEnv } from './context'
import { publicApi } from './public'

const csp = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "style-src 'self'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ')

type SecurityFactory = (env: Bindings, url: URL) => Security | null
export function createApp(security: SecurityFactory) {
  const owner = router(true, security)
  const store = router(false, security)
  return {
    fetch(request: Request, env: Bindings, ctx?: ExecutionContext) {
      const app = new URL(request.url).origin === env.ADMIN_ORIGIN ? owner : store
      return app.fetch(request, env, ctx)
    },
  }
}
function router(admin: boolean, security: SecurityFactory) {
  const app = new Hono<HttpEnv>()
  app.onError((err, c) => {
    if (err instanceof MutationError) return c.json({ error: err.message }, err.status)
    if (err instanceof ZodError) return c.json({ error: 'Periksa kembali data yang dikirim.' }, 422)
    if (err instanceof OrderError) return c.json({ error: err.message }, 422)
    const message = err.message + ' ' + String(err.cause)
    if (message.includes('ACTOR_REVOKED')) return c.json({ error: 'Akses ditolak.' }, 403)
    if (message.includes('MEDIA_IN_USE')) return c.json({ error: 'Foto masih digunakan.' }, 409)
    if (message.includes('REPORT_PRECISION'))
      return c.json(
        { error: 'Nominal melampaui batas ketelitian laporan. Periksa kembali angkanya.' },
        422,
      )
    if (/WRITE_CONFLICT|Versi pesanan sudah berubah|STALE_ORDER_CATALOG/.test(message))
      return c.json({ error: 'Data sudah berubah. Muat ulang dan periksa kembali.' }, 409)
    return c.json({ error: 'Layanan belum tersedia. Coba lagi nanti.' }, 503)
  })
  app.notFound((c) => c.json({ error: 'Tidak ditemukan.' }, 404))

  app.use('*', async (c, next) => {
    const url = new URL(c.req.url)
    await next()
    c.header('Content-Security-Policy', csp)
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'no-referrer')
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (
      admin ||
      c.res.status >= 400 ||
      (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/media/'))
    ) {
      c.header('Cache-Control', 'private, no-store')
    }
  })
  app.use('*', async (c, next) => {
    const url = new URL(c.req.url)
    if (
      c.env.PUBLIC_ORIGIN === c.env.ADMIN_ORIGIN ||
      (!admin && url.origin !== c.env.PUBLIC_ORIGIN)
    )
      return c.notFound()
    const protection = security(c.env, url)
    if (!protection) return c.json({ error: 'Konfigurasi lingkungan belum lengkap.' }, 503)
    const services = bootstrap(c.env, protection)
    c.set('services', services)
    if (admin) {
      const access = await authenticateOwner(c.req.raw, services.identity, services.owners)
      if (access.kind === 'unauthenticated')
        return c.json({ error: 'Masuk melalui Cloudflare Access.' }, 401)
      if (access.kind === 'forbidden') return c.json({ error: 'Akses ditolak.' }, 403)
      c.set('owner', access.owner)
      if (!url.pathname.startsWith('/api/') && c.req.method !== 'GET' && c.req.method !== 'HEAD')
        return c.json({ error: 'Metode tidak tersedia.' }, 405)
    }
    await next()
  })
  app.route('/api', admin ? adminApi : publicApi)
  app.all('/api/*', (c) => c.notFound())
  app.get('*', (c) => asset(c.req.raw, c.env, admin))
  return app
}
