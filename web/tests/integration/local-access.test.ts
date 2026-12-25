import { expect, it } from 'vitest'
import { adminClient, adminOrigin } from './admin-client'
import local from '../../src/server/local'
import production from '../../src/server/worker'
import { D1Owners } from '../../src/modules/identity/adapters/d1-owners'

const admin = 'http://127.0.0.1:8787'
const store = 'http://localhost:8787'
const signIn = '/api/auth/login'
const json = { Origin: admin, 'Content-Type': 'application/json' }

async function fixture() {
  const { bindings: live } = await adminClient()
  const bindings = { ...live, ADMIN_ORIGIN: admin, PUBLIC_ORIGIN: store }
  const db = bindings.DB
  await db
    .prepare(
      "INSERT INTO admins(id,access_subject,display_name,role) VALUES ('dev','local-only','Pemilik uji','owner')",
    )
    .run()
  const request = (path: string, init?: RequestInit, origin = admin) =>
    local.fetch(new Request(origin + path, init), bindings)
  async function login() {
    const response = await request(signIn + '?next=%2F%2Fexample.com', {
      method: 'POST',
      headers: json,
      body: '{}',
    })
    expect(await response.json()).toEqual({ redirect: '/' })
    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Max-Age=3600')
    expect(cookie).not.toMatch(/domain=/i)
    return cookie.split(';')[0]!
  }
  return { request, login, db, live }
}

it('membatasi simulasi ke loopback, origin admin, dan interaksi POST', async () => {
  const { request, login, live, db } = await fixture()
  expect((await request(signIn)).status).toBe(405)
  for (const headers of [
    { ...json, Origin: store },
    { ...json, Origin: 'null' },
    { ...json, 'Sec-Fetch-Site': 'cross-site' },
  ]) {
    const res = await request(signIn, { method: 'POST', headers })
    expect(res.status).toBe(403)
    expect(res.headers.has('set-cookie')).toBe(false)
  }
  expect((await request(signIn, { method: 'POST', headers: json }, store)).status).toBe(404)
  expect((await request('/login', {}, store)).status).toBe(404)
  const cookie = await login()
  for (const path of ['/api/session', signIn, '/login']) {
    const response = await production.fetch(
      new Request(adminOrigin + path, {
        method: path === signIn ? 'POST' : 'GET',
        headers: { Origin: adminOrigin, Cookie: cookie },
      }),
      live,
    )
    expect(response.status).toBe(401)
    expect(response.headers.has('set-cookie')).toBe(false)
  }
  await db.prepare("UPDATE admins SET active=0 WHERE id='dev'").run()
  expect((await request(signIn, { method: 'POST', headers: json })).status).toBe(403)
  expect((await request('/api/session', { headers: { Cookie: cookie } })).status).toBe(403)
  await db.prepare("UPDATE admins SET active=1 WHERE id='dev'").run()
  expect((await request('/api/session', { headers: { Cookie: cookie } })).status).toBe(401)
})

it('mengikat CSRF ke sesi yang benar, mencatat logout dan membersihkan hanya pencabutan kedaluwarsa', async () => {
  const { request, login, db } = await fixture()
  const first = await login()
  const second = await login()
  expect(first).not.toBe(second)
  const get = (Cookie: string) => request('/api/session', { headers: { Cookie } })
  const session = await (
    await get(first)
  ).json<{
    csrfToken: string
    sessionExpiresAt: number
    expiresAt: number
    permissions: string[]
  }>()
  expect(session).toMatchObject({ local: true, owner: { role: 'owner' } })
  expect(session.permissions).toContain('payments:write')
  expect(session.expiresAt).toBeLessThan(session.sessionExpiresAt)
  expect(session).not.toHaveProperty('fingerprint')
  const signOut = (Cookie: string, csrf = session.csrfToken) =>
    request('/api/auth/logout', {
      method: 'POST',
      headers: { ...json, Cookie, 'X-CSRF-Token': csrf },
      body: '{}',
    })
  expect((await signOut(first, '')).status).toBe(403)
  expect((await signOut(second)).status).toBe(403)
  const loggedOut = await signOut(first)
  expect(loggedOut.headers.get('set-cookie')).toContain('Max-Age=0')
  expect(await loggedOut.json()).toEqual({ redirect: '/login' })
  expect((await get(first)).status).toBe(401)
  expect((await get(second)).status).toBe(200)
  const event = await db
    .prepare(
      "SELECT count(*) AS n FROM admin_access_events WHERE admin_id='dev' AND event='logout'",
    )
    .first('n')
  expect(event).toBe(1)
  await db
    .prepare(
      "INSERT INTO revoked_admin_sessions(fingerprint,admin_id,expires_at) VALUES (?,'dev',unixepoch()-30)",
    )
    .bind('0'.repeat(64))
    .run()
  await new D1Owners(db).clean()
  expect(await db.prepare('SELECT count(*) AS n FROM revoked_admin_sessions').first('n')).toBe(1)
  expect((await get(first)).status).toBe(401)
})

it('menutup jalur tanpa izin dan membatasi metode dengan daftar yang eksplisit', async () => {
  const { raw, get } = await adminClient()
  expect((await get('/api/users')).status).toBe(404)
  expect((await get('/api/auth/logout')).status).toBe(405)
  expect((await raw('/api/reports/cashflow', { method: 'POST' })).status).toBe(405)
  expect((await raw('/api/settings', { method: 'HEAD' })).status).toBe(200)
  expect((await raw('/api/media', { method: 'PATCH' })).status).toBe(405)
})
