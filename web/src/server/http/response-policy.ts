import type { MiddlewareHandler } from 'hono'
import { challengeOrigin } from '../../shared/turnstile'
import type { HttpEnv } from './context'

function contentPolicy(orderPage: boolean) {
  return [
    "default-src 'none'",
    orderPage ? "script-src 'self' " + challengeOrigin : "script-src 'self'",
    "script-src-attr 'none'",
    orderPage ? 'frame-src ' + challengeOrigin : "frame-src 'none'",
    "connect-src 'self'",
    "font-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ')
}
const localOnly = contentPolicy(false)
const withVerification = contentPolicy(true)

// Jalankan juga untuk penolakan akses, redirect dan respons galat.
export function responsePolicy(admin: boolean): MiddlewareHandler<HttpEnv> {
  return async (c, next) => {
    await next()
    const path = c.req.path
    const orderPage = !admin && c.res.ok && (path === '/pesan' || path === '/pesan/')
    c.header('Content-Security-Policy', orderPage ? withVerification : localOnly)
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    // Formulir login lokal membutuhkan Origin pada POST ke host yang sama.
    const localLogin = admin && path === '/login' && c.res.ok && c.var.services?.local
    c.header('Referrer-Policy', localLogin ? 'same-origin' : 'no-referrer')
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (admin) c.header('X-Robots-Tag', 'noindex, nofollow')
    if (
      admin ||
      c.res.status >= 400 ||
      (path.startsWith('/api/') && !path.startsWith('/api/media/'))
    ) {
      c.header('Cache-Control', 'private, no-store')
      c.header('Cross-Origin-Resource-Policy', 'same-origin')
    }
  }
}
