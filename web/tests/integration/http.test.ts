import { env } from 'cloudflare:workers'
import { describe, it, expect } from 'vitest'
import { createApp } from '../../src/server/http/app'
import type { Bindings } from '../../src/server/infrastructure/bindings'
import local from '../../src/server/local'
import production from '../../src/server/worker'

const store = 'https://store.example.com'
const admin = 'https://admin.example.com'
const makeBindings = (): Bindings => ({
  ASSETS: { fetch: async () => new Response('Halaman uji') },
  DB: env.DB,
  MEDIA: env.MEDIA,
  PUBLIC_ORIGIN: store,
  ADMIN_ORIGIN: admin,
  ACCESS_AUD: '',
  CSRF_SECRET: crypto.randomUUID(),
  ACCESS_ISSUER: '',
  TURNSTILE_SITE_KEY: '',
  ORDER_LIMITER: { limit: async () => ({ success: true }) },
})
const app = createApp(() => ({
  identity: {
    verify: async (req) => ({
      subject: 'example-owner',
      issuedAt: Math.floor(Date.now() / 1000) - 1,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      sessionKey: req.headers.get('Cf-Access-Jwt-Assertion') ?? 'mock-session',
    }),
  },
  challenge: async (token) => token === 'checked',
}))
const order = {
  items: [{ variantId: 'original-medium', qty: 50 }],
  purpose: 'acara',
  delivery: 'ambil',
  neededOn: '2099-01-01',
  notes: '',
  catalogVersion: 1,
  policyVersion: 1,
  turnstileToken: 'checked',
}
function request(key: string, body: unknown = order, origin = store) {
  return new Request(store + '/api/orders', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  })
}

describe('Batas HTTP pelanggan dan pengelola', () => {
  it('memisahkan host dan menutup akses anonim ke halaman serta API admin', async () => {
    const bindings = makeBindings()
    for (const path of ['/', '/api/session', '/api/dashboard', '/api/orders']) {
      const response = await production.fetch(new Request(admin + path), bindings)
      expect(response.status).toBe(401)
      expect(response.headers.get('cache-control')).toContain('no-store')
    }
    for (const path of [
      store + '/api/dashboard',
      store + '/api/session',
      store + '/api/orders',
      store + '/api/reports/sales',
      'https://example.net/api/storefront',
    ]) {
      expect((await production.fetch(new Request(path), bindings)).status).toBe(404)
    }
    expect((await local.fetch(new Request(admin + '/api/session'), bindings)).status).toBe(503)
    expect((await production.fetch(request(crypto.randomUUID()), bindings)).status).toBe(403)
  })
  it('menolak identitas tidak aktif dan penulisan tanpa origin atau token', async () => {
    const bindings = makeBindings()
    const read = () => app.fetch(new Request(admin + '/api/session'), bindings)
    expect((await read()).status).toBe(403)
    await addOwner()
    expect((await read()).status).toBe(200)
    expect(
      (await app.fetch(new Request(admin + '/api/products', { method: 'POST' }), bindings)).status,
    ).toBe(403)
    await env.DB.prepare('UPDATE admins SET active=0').run()
    expect((await read()).status).toBe(403)
  })
  it('menolak harga browser, JSON tambahan, tanggal tidak sah, token dan origin keliru', async () => {
    const key = crypto.randomUUID()
    const bindings = makeBindings()
    for (const bad of [
      { ...order, price: 1 },
      { ...order, neededOn: '2099-02-31' },
      { ...order, items: [{ qty: 49, variantId: 'original-medium' }] },
      { ...order, items: [{ qty: 1, variantId: 'leci-pending', price: 5000 }] },
    ]) {
      expect((await app.fetch(request(key, bad), bindings)).status).toBe(422)
    }
    expect((await app.fetch(request(key, order, admin), bindings)).status).toBe(403)
    expect(
      (await app.fetch(request(key, { ...order, turnstileToken: 'invalid' }), bindings)).status,
    ).toBe(403)
    expect(
      (await app.fetch(request(key, { ...order, notes: 'x'.repeat(17000) }), bindings)).status,
    ).toBe(413)
    expect(
      (
        await app.fetch(request(key), {
          ...bindings,
          ORDER_LIMITER: { limit: async () => ({ success: false }) },
        })
      ).status,
    ).toBe(429)
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first('n')).toBe(0)
  })
  it('hanya memulihkan bukti cocok dan tidak membuat pesanan walau katalog masih sesuai', async () => {
    const bindings = makeBindings()
    const key = crypto.randomUUID()
    const recover = (body: unknown = order) =>
      app.fetch(
        new Request(store + '/api/orders?summary=1&recover=1', request(key, body)),
        bindings,
      )
    expect((await recover()).status).toBe(409)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM orders').first('n')).toBe(0)
    const saved = await app.fetch(request(key), bindings)
    expect(saved.status).toBe(201)
    const { reference } = await saved.json<{ reference: string }>()
    expect((await recover({ ...order, turnstileToken: '' })).status).toBe(403)
    expect((await recover({ ...order, notes: 'Perubahan' })).status).toBe(409)
    const receipt = await recover()
    expect(receipt.status).toBe(200)
    expect(await receipt.json()).toMatchObject({
      reference,
      summary: { totalCups: 50, subtotalIdr: 250000 },
    })
    expect(await env.DB.prepare('SELECT count(*) AS n FROM orders').first('n')).toBe(1)
  })

  it('mencatat tepat sekali, menerima ulang setelah revisi dan menampilkan kode kepada pemilik', async () => {
    const bindings = makeBindings()
    const key = crypto.randomUUID()
    const menu = await app.fetch(new Request(store + '/api/storefront'), bindings)
    expect(await menu.json()).toMatchObject({
      name: 'Dapoer Ibu17',
      whatsappNumber: null,
      catalogVersion: 1,
    })
    const saved = await app.fetch(request(key), bindings)
    expect(saved.status).toBe(201)
    const { reference } = await saved.json<{ reference: string }>()
    expect(reference).toMatch(/^D17-[A-Z0-9]{6}$/)
    await env.DB.prepare('UPDATE site_settings SET catalog_version=2').run()
    const replay = await app.fetch(request(key), bindings)
    expect(replay.status).toBe(200)
    expect(await replay.json()).toEqual({ reference })
    const conflict = await app.fetch(request(key, { ...order, notes: 'berbeda' }), bindings)
    expect(conflict.status).toBe(409)
    expect(await conflict.json()).toMatchObject({ code: 'keyConflict' })
    const changed = await app.fetch(request(crypto.randomUUID()), bindings)
    expect(changed.status).toBe(409)
    expect(await changed.json()).toMatchObject({ code: 'catalogChanged' })
    await addOwner()
    const result = await app.fetch(new Request(admin + '/api/dashboard'), bindings)
    expect(await result.json()).toMatchObject({
      pending: 1,
      today: 0,
      cashIdr: 0,
      orders: [{ reference, status: 'requested' }],
    })
    const found = await app.fetch(
      new Request(admin + '/api/orders?reference=' + reference),
      bindings,
    )
    expect(await found.json()).toMatchObject({ orders: [{ reference }] })
    expect(
      (await app.fetch(new Request(admin + '/api/reports/sales?month=2027-13'), bindings)).status,
    ).toBe(422)
  })
  it('hanya menyajikan foto R2 yang terkait produk terbit', async () => {
    await addOwner()
    await env.MEDIA.put('private/fixture', 'fixture')
    await env.DB.prepare(
      "INSERT INTO media(id,object_key,content_type,size_bytes,uploaded_by) VALUES ('gambar','private/fixture','image/webp',7,'owner')",
    ).run()
    const get = () => app.fetch(new Request(store + '/api/media/gambar'), makeBindings())
    expect((await get()).status).toBe(404)
    await env.DB.prepare("UPDATE products SET photo_id='gambar' WHERE id='original'").run()
    const photo = await get()
    expect(photo.headers.get('cache-control')).toBe('public, max-age=60, must-revalidate')
    expect(photo.headers.get('content-type')).toBe('image/webp')
    expect(photo.headers.get('x-content-type-options')).toBe('nosniff')
    expect(new TextDecoder().decode(await photo.arrayBuffer())).toBe('fixture')
    await env.DB.prepare("UPDATE products SET archived_at=unixepoch() WHERE id='original'").run()
    const archived = await get()
    expect(archived.status).toBe(404)
    expect(archived.headers.get('cache-control')).toContain('no-store')
  })
})
async function addOwner() {
  await env.DB.prepare(
    "INSERT INTO admins(id,access_subject,display_name,role) VALUES ('owner','example-owner','Pemilik uji','owner')",
  ).run()
}

describe('Kontak pelanggan tanpa JavaScript', () => {
  it('tidak menawarkan kontak kosong atau nomor tetap', async () => {
    const response = await app.fetch(new Request(store + '/kontak'), makeBindings())
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const content = await response.text()
    expect(content).toContain('Nomor WhatsApp toko belum tersedia')
    expect(content).not.toContain('wa.me')
  })
  it('menggunakan kontak terbit dan mengamankan nama toko', async () => {
    const number = '62' + '810'.padEnd(11, '0')
    await env.DB.prepare("UPDATE site_settings SET name=?,whatsapp_number=? WHERE id='public'")
      .bind('<b>Toko</b>', number)
      .run()
    const response = await app.fetch(new Request(store + '/kontak'), makeBindings())
    const content = await response.text()
    expect(content).toContain('https://wa.me/' + number)
    expect(content).not.toContain('<b>Toko</b>')
    expect(content).toContain('&lt;b&gt;Toko')
  })
})
