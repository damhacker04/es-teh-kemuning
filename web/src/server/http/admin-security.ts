import { permissionsFor } from '../../modules/identity/domain/permissions'
import { jwtVerify, SignJWT } from 'jose'
import type { Context, MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { MutationError } from '../../shared/errors'
import { adminJsonBytes } from '../../contracts/admin-limits'
import type { HttpEnv } from './context'

type AdminContext = Context<HttpEnv>
const jsonLimit = bodyLimit({
  maxSize: adminJsonBytes,
  onError: (c) => c.json({ error: 'Data terlalu besar.' }, 413),
})
const mediaLimit = bodyLimit({
  maxSize: 3 * 1024 * 1024,
  onError: (c) => c.json({ error: 'Foto maksimal 3 MiB.' }, 413),
})

function signingKey(c: AdminContext) {
  const key = c.var.services.csrfSecret
  if (!key || key.length < 32)
    throw new MutationError(503, 'Perlindungan sesi belum dikonfigurasi.')
  return new TextEncoder().encode(key)
}

export async function logout(c: AdminContext) {
  const { local, owners } = c.var.services
  await owners.revoke(c.var.owner.id, c.var.session)
  if (local) c.header('Set-Cookie', local.clearCookie)
  return c.json({ redirect: local ? '/login' : '/cdn-cgi/access/logout' })
}

function recentUntil(c: AdminContext, now: number) {
  const issued = c.var.session.authenticatedAt
  return issued && issued <= now + 30 ? Math.min(c.var.session.expiresAt, issued + 600) : 0
}

export async function session(c: AdminContext) {
  const sessionExpiresAt = c.var.session.expiresAt
  const serverTime = Math.floor(Date.now() / 1000)
  const expiresAt = Math.min(sessionExpiresAt, serverTime + 1800)
  const csrfToken = await new SignJWT({ session: c.var.session.fingerprint })
    .setProtectedHeader({ alg: 'HS256', typ: 'csrf+jwt' })
    .setSubject(c.var.owner.id)
    .setAudience(c.env.ADMIN_ORIGIN)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .setJti(crypto.randomUUID())
    .sign(signingKey(c))
  return c.json({
    owner: c.var.owner,
    permissions: permissionsFor(c.var.owner.role),
    local: !!c.var.services.local,
    sessionExpiresAt,
    correctionUntil: recentUntil(c, serverTime),
    serverTime,
    csrfToken,
    expiresAt,
  })
}

async function checkToken(c: AdminContext) {
  const token = c.req.header('X-CSRF-Token')
  if (!token || token.length > 1024) return false
  const key = signingKey(c)
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      typ: 'csrf+jwt',
      subject: c.var.owner.id,
      audience: c.env.ADMIN_ORIGIN,
      requiredClaims: ['iat', 'exp', 'jti', 'session'],
      maxTokenAge: 1800,
    })
    return payload.session === c.var.session.fingerprint
  } catch {
    return false
  }
}

export const guardWrite: MiddlewareHandler<HttpEnv> = async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return next()
  if (!['PATCH', 'DELETE', 'POST'].includes(c.req.method))
    return c.json({ error: 'Metode tidak tersedia.' }, 405)
  const site = c.req.header('Sec-Fetch-Site')
  if (
    c.req.header('Origin') !== c.env.ADMIN_ORIGIN ||
    (site && site !== 'same-origin') ||
    !(await checkToken(c))
  ) {
    return c.json({ error: 'Periksa sesi dan muat ulang halaman.' }, 403)
  }
  if (c.req.path === '/api/media' && c.req.method === 'POST') return mediaLimit(c, next)
  if (c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    return c.json({ error: 'Gunakan JSON untuk operasi ini.' }, 415)
  }
  return jsonLimit(c, async () => {
    let data: unknown
    try {
      data = await c.req.json<unknown>()
    } catch {
      throw new MutationError(400, 'JSON tidak valid.')
    }
    if (
      data !== null &&
      typeof data === 'object' &&
      ('confirmWhatsappNumber' in data || ('type' in data && data.type === 'adjustment'))
    ) {
      const now = Date.now() / 1000
      if (now > recentUntil(c, now)) {
        c.header('X-Admin-Reauth', 'required')
        throw new MutationError(
          403,
          'Masuk kembali sebelum mengubah nomor atau mengoreksi pembayaran.',
        )
      }
    }
    await next()
  })
}
