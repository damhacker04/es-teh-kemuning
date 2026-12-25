import { Hono } from 'hono'
import { html } from 'hono/html'
import { ZodError } from 'zod'
import { MutationError } from '../../shared/errors'
import { OrderError } from '../../modules/orders/domain/types'
import { authenticateOwner } from '../../modules/identity/application/owner'
import { bootstrap, type Security } from '../bootstrap'
import type { Bindings } from '../infrastructure/bindings'
import { adminApi } from './admin'
import { adminPages, asset } from './assets'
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
    c.header('Referrer-Policy', admin && url.pathname === '/login' ? 'same-origin' : 'no-referrer')
    if (admin) {
      c.header('Cross-Origin-Resource-Policy', 'same-origin')
      c.header('X-Robots-Tag', 'noindex, nofollow')
    }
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
      const local = services.local
      const login = await local?.handle(c.req.raw)
      if (login) return login
      const access = await authenticateOwner(
        c.req.raw,
        services.identity,
        services.owners,
        services.fingerprint,
      )
      if (access.kind !== 'authorized') {
        const status = access.kind === 'forbidden' ? 403 : 401
        const path = url.pathname.replace(/\/$/, '') || '/'
        if (c.req.method === 'GET' && adminPages.has(path)) {
          if (local && status === 401)
            return c.redirect('/login?next=' + encodeURIComponent(path), 302)
          if (c.req.header('Accept')?.includes('text/html')) {
            const message =
              status === 403 ? 'Akun ini tidak memiliki akses ke toko.' : 'Sesi pengelola berakhir.'
            const logout = local ? '/login' : '/cdn-cgi/access/logout'
            return c.html(
              `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Akses pengelola · Dapoer Ibu17</title><main><h1>${message}</h1><p>Gunakan akun pemilik yang terdaftar.</p><a href="${logout}">Ganti akun</a></main></html>`,
              status,
            )
          }
        }
        return c.json(
          { error: status === 401 ? 'Silakan masuk kembali.' : 'Akses ditolak.' },
          status,
        )
      }
      c.set('owner', access.owner)
      c.set('session', access.session)
      if (!url.pathname.startsWith('/api/') && c.req.method !== 'GET' && c.req.method !== 'HEAD')
        return c.json({ error: 'Metode tidak tersedia.' }, 405)
    }
    await next()
  })
  if (!admin) {
    // Kontak untuk browser tanpa JavaScript. Hanya nomor yang sudah diterbitkan
    // dan divalidasi oleh adaptor konten, tidak ditanam dalam berkas statis.
    app.get('/kontak', async (c) => {
      c.header('Cache-Control', 'no-store')
      const { name, whatsappNumber } = await c.var.services.content.published()
      return c.html(
        html`<!doctype html>
          <html lang="id">
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <title>Kontak · ${name}</title>
            <main>
              <h1>${name}</h1>
              <p>
                ${
                  whatsappNumber
                    ? html`<a href="https://wa.me/${whatsappNumber}" rel="noreferrer"
                        >Hubungi toko lewat WhatsApp ↗</a
                      >`
                    : 'Nomor WhatsApp toko belum tersedia.'
                }
              </p>
              <p>
                Halaman ini tidak menyimpan pesanan. Jika kamu sudah mencoba menyimpan permintaan,
                minta Om Agus memeriksanya sebelum memesan lagi.
              </p>
              <a href="/">Beranda</a> · <a href="/ketentuan">Ketentuan</a>
            </main>
          </html>`,
      )
    })
  }
  app.route('/api', admin ? adminApi : publicApi)
  app.all('/api/*', (c) => c.notFound())
  app.get('*', (c) => asset(c.req.raw, c.env, admin))
  return app
}
