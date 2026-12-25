import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { expect, it } from 'vitest'
import type { Settings } from '../../src/contracts/management'
import { cloudflareAccess } from '../../src/modules/identity/adapters/cloudflare-access'
import { createApp } from '../../src/server/http/app'
import { adminClient, adminOrigin } from './admin-client'

it('memeriksa identitas Access, autentikasi ulang, logout per sesi dan pencabutan akun', async () => {
  const { bindings, ownerId } = await adminClient()
  const issuer = 'https://toko-uji.cloudflareaccess.com'
  const audience = 'a'.repeat(64)
  const kid = crypto.randomUUID()
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid }] })
  const app = createApp(() => ({
    identity: cloudflareAccess(issuer, audience, keys),
    challenge: async () => true,
  }))

  const iat = Math.floor(Date.now() / 1000) - 10
  function issue(sub: string, authTime?: number) {
    return new SignJWT({ type: 'app', auth_time: authTime })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid })
      .setIssuer(issuer)
      .setAudience([audience])
      .setSubject(sub)
      .setJti(crypto.randomUUID())
      .setIssuedAt(iat)
      .setNotBefore(iat)
      .setExpirationTime(iat + 3600)
      .sign(privateKey)
  }

  function get(token: string, path = '/api/session') {
    const headers = { 'Cf-Access-Jwt-Assertion': token }
    return app.fetch(new Request(adminOrigin + path, { headers }), bindings)
  }
  function write(token: string, csrf: string, method: string, path: string, body: unknown) {
    return app.fetch(
      new Request(adminOrigin + path, {
        method,
        headers: {
          'Cf-Access-Jwt-Assertion': token,
          'X-CSRF-Token': csrf,
          'Content-Type': 'application/json',
          Origin: adminOrigin,
        },
        body: JSON.stringify(body),
      }),
      bindings,
    )
  }

  expect((await get(await issue(crypto.randomUUID()))).status).toBe(403)
  const first = await issue(ownerId)
  const second = await issue(ownerId, iat)
  const session = await get(first)
  expect(session.status).toBe(200)
  const { owner, csrfToken } = await session.json<{ owner: { id: string }; csrfToken: string }>()
  expect(owner.id).toBe(ownerId)
  const { csrfToken: otherCsrf } = await (await get(second)).json<{ csrfToken: string }>()

  // Token baru tanpa auth_time belum membuktikan autentikasi ulang.
  const settings = await (await get(first, '/api/settings')).json<Settings>()
  const phone = '6280000000000'
  const change = { ...settings, whatsappNumber: phone, confirmWhatsappNumber: phone }
  expect((await write(first, csrfToken, 'PATCH', '/api/settings', change)).status).toBe(403)
  expect((await write(second, otherCsrf, 'PATCH', '/api/settings', change)).status).toBe(200)

  const logout = '/api/auth/logout'
  expect((await write(first, otherCsrf, 'POST', logout, {})).status).toBe(403)
  const signedOut = await write(first, csrfToken, 'POST', logout, {})
  expect(signedOut.status).toBe(200)
  expect(await signedOut.json()).toEqual({ redirect: '/cdn-cgi/access/logout' })
  expect((await get(first)).status).toBe(401)
  expect((await get(second)).status).toBe(200)

  const db = bindings.DB
  await db.prepare('UPDATE admins SET active=0 WHERE id=?').bind(ownerId).run()
  expect((await get(second)).status).toBe(403)
  await db
    .prepare('UPDATE admins SET active=1, revoked_before=unixepoch() WHERE id=?')
    .bind(ownerId)
    .run()
  expect((await get(second)).status).toBe(401)
})
