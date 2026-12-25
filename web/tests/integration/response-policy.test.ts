import { describe, expect, it } from 'vitest'
import worker from '../../src/server/worker'
import { adminClient, adminOrigin } from './admin-client'

const widget = 'https://challenges.cloudflare.com'

function browserPolicy(response: Response, order = false) {
  const headers = response.headers
  expect(headers.get('content-security-policy')?.split('; ').sort()).toEqual(
    [
      "default-src 'none'",
      order ? "script-src 'self' " + widget : "script-src 'self'",
      "script-src-attr 'none'",
      order ? 'frame-src ' + widget : "frame-src 'none'",
      "connect-src 'self'",
      "style-src 'self'",
      "font-src 'self'",
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].sort(),
  )
  expect(headers.get('x-content-type-options')).toBe('nosniff')
  expect(headers.get('x-frame-options')).toBe('DENY')
  expect(headers.get('referrer-policy')).toBe('no-referrer')
  expect(headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()')
  expect(headers.has('access-control-allow-origin')).toBe(false)
  expect(headers.has('access-control-allow-credentials')).toBe(false)
}

function privatePolicy(response: Response) {
  browserPolicy(response)
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
}

describe('Kebijakan respons HTTP', () => {
  it('hanya formulir pelanggan yang memerlukan skrip dan bingkai verifikasi', async () => {
    const { publicFetch } = await adminClient()
    for (const path of ['/', '/ketentuan', '/kontak', '/pesan?rasa=apel', '/pesan/']) {
      const page = await publicFetch(path)
      expect(page.status).toBe(200)
      browserPolicy(page, path.startsWith('/pesan'))
      expect(page.headers.has('x-robots-tag')).toBe(false)
      expect(page.headers.has('set-cookie')).toBe(false)
    }
    const menu = await publicFetch('/api/storefront')
    expect(menu.status).toBe(200)
    privatePolicy(menu)
    const missing = await publicFetch('/laporan')
    expect(missing.status).toBe(404)
    privatePolicy(missing)
  })

  it('melindungi halaman, aset, sesi, keuangan dan penolakan admin dari cache dan indeks', async () => {
    const { get } = await adminClient()
    for (const [path, status] of [
      ['/laporan', 200],
      ['/pembayaran', 200],
      ['/_astro/modul.js', 200],
      ['/api/session', 200],
      ['/api/reports/sales?month=2027-03', 200],
      ['/api/reports/sales?month=2027-13', 422],
      ['/pesan', 404],
    ] as const) {
      const response = await get(path)
      expect(response.status, path).toBe(status)
      privatePolicy(response)
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    }
  })

  it('pintu masuk rilis membatasi origin, memerlukan HTTPS dan tidak menyediakan sesi simulasi', async () => {
    const { bindings } = await adminClient()
    const other = 'https://other.example.com'
    for (const [origin, path, status, overrides] of [
      [other, '/', 404, {}],
      [adminOrigin, '/', 404, { PUBLIC_ORIGIN: adminOrigin }],
      ['http://store.example.com', '/', 503, { PUBLIC_ORIGIN: 'http://store.example.com' }],
      ['https://store.invalid', '/', 503, { PUBLIC_ORIGIN: 'https://store.invalid' }],
      [adminOrigin, '/login', 401, {}],
      [adminOrigin, '/api/session', 401, {}],
      [adminOrigin, '/laporan', 401, {}],
    ] as const) {
      const response = await worker.fetch(
        new Request(origin + path, { headers: { accept: 'text/html' } }),
        { ...bindings, ...overrides },
      )
      expect(response.status, path).toBe(status)
      privatePolicy(response)
      expect(response.headers.has('set-cookie')).toBe(false)
      expect(response.headers.has('location')).toBe(false)
      expect(await response.text()).not.toContain('Halaman uji')
    }
  })
})

describe('Ketersediaan layanan', () => {
  const unavailable = () => {
    throw new Error('Detail internal simulasi')
  }

  async function expectUnavailable(response: Response) {
    expect(response.status).toBe(503)
    privatePolicy(response)
    expect(await response.json()).toEqual({ error: 'Layanan belum tersedia. Coba lagi nanti.' })
  }
  it('kegagalan aset dan D1 dibatasi ke respons umum, termasuk untuk pemilik', async () => {
    const { bindings, publicFetch, get } = await adminClient()
    bindings.ASSETS = { fetch: unavailable }
    await expectUnavailable(await publicFetch('/ketentuan'))
    await expectUnavailable(await publicFetch('/pesan'))
    await expectUnavailable(await get('/laporan'))
    bindings.DB = Object.create(bindings.DB, { prepare: { value: unavailable } })
    await expectUnavailable(await publicFetch('/api/storefront'))
    await expectUnavailable(await get('/api/session'))
  })
  it('gangguan R2 tidak mengungkap lokasi foto atau menyimpan galat di cache publik', async () => {
    const { bindings, publicFetch, ownerId } = await adminClient()
    await bindings.DB.prepare(
      "INSERT INTO media(id,object_key,content_type,size_bytes,uploaded_by) VALUES ('uji','private/foto-uji','image/webp',7,?)",
    )
      .bind(ownerId)
      .run()
    await bindings.DB.prepare("UPDATE products SET photo_id='uji' WHERE id='original'").run()
    bindings.MEDIA = Object.create(bindings.MEDIA, { get: { value: unavailable } })
    await expectUnavailable(await publicFetch('/api/media/uji'))
  })
})
