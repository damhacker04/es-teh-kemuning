import { env } from 'cloudflare:workers'
import { it, expect, describe } from 'vitest'
import { D1Library } from '../../src/modules/catalog/adapters/d1-library'
import { createApp } from '../../src/server/http/app'
import { assertChanged, audit } from '../../src/server/infrastructure/writes'
import { adminClient, adminOrigin, publicOrigin } from './admin-client'

const png = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  ),
  (ch) => ch.charCodeAt(0),
)

describe('Perlindungan mutasi pengelola', () => {
  it('memeriksa metode, origin, sesi Access, pemilik dan format isi sebelum menulis', async () => {
    const one = await adminClient()
    const other = await adminClient()
    const path = '/api/products'
    const post = (headers: Record<string, string>, body = '{}') =>
      one.raw(path, {
        method: 'POST',
        headers: {
          Origin: adminOrigin,
          'X-CSRF-Token': one.csrfToken,
          'Content-Type': 'application/json',
          ...headers,
        },
        body,
      })
    expect((await one.raw(path, { method: 'PUT' })).status).toBe(405)
    for (const headers of [
      { Origin: publicOrigin },
      { Origin: 'null' },
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'X-CSRF-Token': '' },
      { 'X-CSRF-Token': other.csrfToken },
      { 'Cf-Access-Jwt-Assertion': 'berubah' },
    ] as Record<string, string>[]) {
      const response = await post(headers)
      expect(response.status).toBe(403)
      expect(response.headers.get('cache-control')).toContain('no-store')
    }
    expect((await post({ 'Content-Type': 'text/plain' })).status).toBe(415)
    expect((await post({}, '{')).status).toBe(400)
    expect((await post({}, 'x'.repeat(66000))).status).toBe(413)
    expect((await post({})).status).toBe(422)
    expect((await one.publicFetch('/api/session')).status).toBe(404)
    one.bindings.CSRF_SECRET = ''
    expect((await one.get('/api/session')).status).toBe(503)
    expect((await one.get('/api/products')).status).toBe(200)
    expect((await post({})).status).toBe(503)
  })
  it('meminta login baru untuk koreksi dan verifikasi kontak setelah sepuluh menit', async () => {
    const { ownerId, csrfToken, bindings } = await adminClient()
    const app = createApp(() => ({
      identity: {
        verify: async (req) => ({
          subject: ownerId,
          issuedAt: Math.floor(Date.now() / 1000) - 1,
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          sessionKey: req.headers.get('Cf-Access-Jwt-Assertion') ?? 'mock-session',
          authenticatedAt: Math.floor(Date.now() / 1000) - 610,
        }),
      },
      challenge: async () => true,
    }))
    for (const [method, path, payload] of [
      ['POST', '/api/orders/id/payments', { type: 'adjustment' }],
      ['PATCH', '/api/settings', { confirmWhatsappNumber: null }],
    ] as const) {
      const res = await app.fetch(
        new Request(adminOrigin + path, {
          method,
          headers: {
            Origin: adminOrigin,
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify(payload),
        }),
        bindings,
      )
      expect(res.status).toBe(403)
      expect(res.headers.get('X-Admin-Reauth')).toBe('required')
      expect(await res.text()).toContain('Masuk kembali')
    }
  })
  it('membatalkan seluruh batch ketika aktor dicabut atau tidak ada baris yang diubah', async () => {
    const { ownerId } = await adminClient()
    const db = env.DB
    for (const target of ['missing', 'public']) {
      if (target === 'public') await db.prepare('UPDATE admins SET active=0').run()
      await expect(
        db.batch([
          db.prepare('UPDATE site_settings SET name=? WHERE id=?').bind('Perubahan', target),
          assertChanged(db),
          audit(db, ownerId, 'test', 'settings', target),
        ]),
      ).rejects.toThrow(target === 'missing' ? 'WRITE_CONFLICT' : 'ACTOR_REVOKED')
    }
    expect(await db.prepare('SELECT name FROM site_settings').first('name')).toBe('Dapoer Ibu17')
    expect(await db.prepare('SELECT count(*) AS n FROM audit_log').first('n')).toBe(0)
  })
})

describe('Foto privat dan penerbitan', () => {
  it('menolak format, ukuran dan isi yang tidak cocok', async () => {
    const { raw, csrfToken } = await adminClient()
    const upload = (type: string, body: Uint8Array) =>
      raw('/api/media', {
        method: 'POST',
        headers: { Origin: adminOrigin, 'X-CSRF-Token': csrfToken, 'Content-Type': type },
        body,
      })
    expect((await upload('image/svg+xml', new TextEncoder().encode('<svg/>'))).status).toBe(415)
    expect((await upload('image/jpeg', png)).status).toBe(422)
    expect((await upload('image/png', png.slice(0, 14))).status).toBe(422)
    expect((await upload('image/png', new Uint8Array(3 * 1024 * 1024 + 1))).status).toBe(413)
    const wide = png.slice()
    new DataView(wide.buffer).setUint32(16, 5000)
    expect((await upload('image/png', wide)).status).toBe(422)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM media').first('n')).toBe(0)
  })
  it('menerbitkan foto hasil enkode ulang saja, menolak pelepasan foto terpakai, menjaga arsip privat', async () => {
    const { get, raw, csrfToken, publicFetch, send } = await adminClient()
    const res = await raw('/api/media', {
      method: 'POST',
      headers: { Origin: adminOrigin, 'X-CSRF-Token': csrfToken, 'Content-Type': 'image/png' },
      body: png,
    })
    expect(res.status).toBe(201)
    const data = await res.json<{ id: string }>()
    expect(data).toMatchObject({ width: 1, height: 1, contentType: 'image/webp', version: 1 })
    expect(data).not.toHaveProperty('objectKey')
    const path = '/api/media/' + data.id
    expect((await publicFetch(path)).status).toBe(404)
    expect((await get(path)).status).toBe(200)
    const list = await (await get('/api/media')).json()
    expect(list).toMatchObject({ media: [{ id: data.id, attached: false }] })
    const bind = (version: number, photoId: string | null) =>
      send('PATCH', '/api/products/original', { version, photoId })
    expect((await bind(1, data.id)).status).toBe(200)
    const published = await publicFetch(path)
    expect(published.headers.get('content-type')).toBe('image/webp')
    expect(new TextDecoder().decode((await published.arrayBuffer()).slice(8, 12))).toBe('WEBP')
    expect((await send('DELETE', path, { version: 1 })).status).toBe(409)
    expect((await bind(2, null)).status).toBe(200)
    expect((await send('DELETE', path, { version: 1 })).status).toBe(200)
    expect((await get(path)).status).toBe(404)
    expect((await publicFetch(path)).status).toBe(404)
    expect(await env.MEDIA.head('catalog/' + data.id + '.webp')).not.toBeNull()
    expect((await bind(3, data.id)).status).toBe(422)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM media_uploads').first('n')).toBe(0)
  })
  it('membersihkan hanya unggahan gagal yang sudah melewati masa tunggu', async () => {
    const { ownerId } = await adminClient()
    const library = new D1Library(env.DB, env.MEDIA)
    for (const id of ['baru', 'lama']) {
      await library.reserve(id, ownerId)
      await env.MEDIA.put('catalog/' + id + '.webp', 'fixture')
    }
    await env.DB.prepare(
      "UPDATE media_uploads SET created_at=unixepoch()-86401 WHERE id='lama'",
    ).run()
    expect(await library.clean()).toBe(1)
    expect(await env.MEDIA.head('catalog/lama.webp')).toBeNull()
    expect(await env.MEDIA.head('catalog/baru.webp')).not.toBeNull()
    expect(await library.clean()).toBe(0)
  })
})
