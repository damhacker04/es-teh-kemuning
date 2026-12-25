import { jwtVerify, SignJWT } from 'jose'
import { createApp } from './http/app'
import { destination, localLoginPage, loginStyle } from './http/local-login'

let csrfSecret: string | undefined
let signingKey: Uint8Array | undefined
const sessionLifetime = 3600
const cookieName = 'd17_local'
const publicLoginFiles = new Set(['/brand/logo.jpg', '/fonts/fraunces.woff2', '/fonts/inter.woff2'])

// Entrypoint ini hanya untuk wrangler dev --local. Kunci hilang saat proses dimulai ulang.
export default createApp((env, url) => {
  const port = url.port
  if (
    !['8787', '8788'].includes(port) ||
    env.PUBLIC_ORIGIN !== 'http://localhost:' + port ||
    env.ADMIN_ORIGIN !== 'http://127.0.0.1:' + port ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    return null

  const audience = env.ADMIN_ORIGIN
  const key = (signingKey ??= crypto.getRandomValues(new Uint8Array(32)))
  const cookie = (value: string, age: number) =>
    `${cookieName}_${port}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`
  return {
    csrfSecret: (csrfSecret ??= crypto.randomUUID()),
    identity: {
      async verify(request) {
        const token = request.headers
          .get('Cookie')
          ?.split(';')
          .map((x) => x.trim())
          .find((x) => x.startsWith(cookieName + '_' + port + '='))
          ?.split('=')[1]
        if (!token) return null
        try {
          const { payload } = await jwtVerify(token, key, {
            algorithms: ['HS256'],
            typ: 'local+jwt',
            audience,
            subject: 'local-only',
            requiredClaims: ['iat', 'exp', 'jti'],
            maxTokenAge: sessionLifetime,
          })
          if (!payload.jti || !payload.iat || !payload.exp) return null
          return {
            subject: 'local-only',
            sessionKey: payload.jti,
            issuedAt: payload.iat,
            authenticatedAt: payload.iat,
            expiresAt: payload.exp,
          }
        } catch {
          return null
        }
      },
    },
    local: {
      clearCookie: cookie('', 0),
      async handle(request) {
        const path = url.pathname
        if (request.method === 'GET') {
          if (path === '/login') return localLoginPage(url)
          if (path === '/login.css')
            return new Response(loginStyle, {
              headers: { 'Content-Type': 'text/css; charset=utf-8' },
            })
          if (publicLoginFiles.has(path)) return env.ASSETS.fetch(new Request(url))
        }
        if (path !== '/api/auth/login') return null
        if (request.method !== 'POST') return new Response(null, { status: 405 })
        const site = request.headers.get('Sec-Fetch-Site')
        if (request.headers.get('Origin') !== audience || (site && site !== 'same-origin'))
          return Response.json({ error: 'Asal permintaan tidak sesuai.' }, { status: 403 })
        const type = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()
        const form = type === 'application/x-www-form-urlencoded'
        if (!form && type !== 'application/json') return new Response(null, { status: 415 })
        const now = Math.floor(Date.now() / 1000)
        const owner = await env.DB.prepare(
          "SELECT id FROM admins WHERE access_subject='local-only' AND active=1 AND role='owner' AND revoked_before < ?",
        )
          .bind(now)
          .first()
        if (!owner)
          return Response.json(
            { error: 'Pemilik lokal tidak aktif. Periksa basis data lokal.' },
            { status: 403 },
          )
        const value = await new SignJWT({})
          .setProtectedHeader({ alg: 'HS256', typ: 'local+jwt' })
          .setSubject('local-only')
          .setJti(crypto.randomUUID())
          .setAudience(audience)
          .setIssuedAt(now)
          .setExpirationTime(now + sessionLifetime)
          .sign(key)
        const redirect = destination(url)
        const headers = { 'Set-Cookie': cookie(value, sessionLifetime) }
        if (form)
          return new Response(null, { status: 303, headers: { ...headers, Location: redirect } })
        return Response.json({ redirect }, { headers })
      },
    },
    challenge: async () => true,
  }
})
