import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { adminClient, publicOrigin } from './admin-client'
import type {
  Policies,
  Product,
  ProductInput,
  Promotion,
  Settings,
} from '../../src/contracts/management'
import type { Variant } from '../../src/modules/orders/domain/types'

type Client = Awaited<ReturnType<typeof adminClient>>
const medium = { size: 'medium', volumeMl: 540, unitPriceIdr: 5000 } as const
const product: ProductInput = {
  name: 'Minuman uji',
  slug: 'minuman-uji',
  displayOrder: 8,
  photoId: null,
  published: false,
  variants: [medium],
}

async function snapshot(client: Client) {
  const response = await client.publicFetch('/api/storefront')
  expect(response.status).toBe(200)
  return response.json<{
    catalogVersion: number
    policyVersion: number
    variants: Variant[]
    promotions: Pick<Promotion, 'title' | 'description' | 'photoId'>[]
  }>()
}

async function order(client: Client, policyVersion: number, qty: number) {
  return client.publicFetch('/api/orders', {
    method: 'POST',
    headers: {
      Origin: publicOrigin,
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify({
      items: [{ variantId: 'original-medium', qty }],
      purpose: 'acara',
      delivery: 'ambil',
      neededOn: '2099-01-01',
      notes: '',
      catalogVersion: 1,
      policyVersion,
      turnstileToken: 'checked',
    }),
  })
}

async function photo(ownerId: string) {
  await env.DB.prepare(
    `INSERT INTO media(id,object_key,content_type,size_bytes,uploaded_by)
    VALUES ('foto-1','private/test','image/webp',4,?)`,
  )
    .bind(ownerId)
    .run()
  await env.MEDIA.put('private/test', 'test')
}

describe('Pengelolaan katalog dan publikasi', () => {
  it('membedakan draf, terbit dan arsip serta mencatat pelaku', async () => {
    const client = await adminClient()
    const { get, send, publicFetch, ownerId } = client
    await photo(ownerId)
    const created = await send('POST', '/api/products', { ...product, photoId: 'foto-1' })
    expect(created.status).toBe(201)
    const { id, version } = await created.json<{ id: string; version: number }>()
    const path = '/api/products/' + id
    expect(await (await get(path)).json()).toEqual({
      ...product,
      photoId: 'foto-1',
      id,
      version: 1,
    })
    const list = await (await get('/api/products')).json<{ products: Product[] }>()
    expect(list.products).toHaveLength(9)
    expect((await snapshot(client)).variants).toHaveLength(12)
    expect((await publicFetch('/api/media/foto-1')).status).toBe(404)
    expect((await send('POST', '/api/products', product)).status).toBe(409)
    expect((await send('PATCH', path, { version, published: true })).status).toBe(200)
    const live = await snapshot(client)
    expect(live.catalogVersion).toBe(2)
    expect(live.variants.find((v) => v.productId === id)).toMatchObject({
      photoId: 'foto-1',
      unitPriceIdr: 5000,
    })
    expect((await publicFetch('/api/media/foto-1')).status).toBe(200)
    expect((await send('DELETE', path, { version })).status).toBe(409)
    expect((await send('DELETE', path, { version: 2 })).status).toBe(200)
    expect((await get(path)).status).toBe(404)
    expect((await snapshot(client)).variants).toHaveLength(12)
    expect((await publicFetch('/api/media/foto-1')).status).toBe(404)
    expect(
      await env.DB.prepare('SELECT count(*) n FROM audit_log WHERE entity_id=? AND actor_id=?')
        .bind(id, ownerId)
        .first('n'),
    ).toBe(3)
  })

  it('menjaga alamat tautan ketika nama produk berubah dan sesudah arsip', async () => {
    const { send, get } = await adminClient()
    const path = '/api/products/original'
    expect((await send('PATCH', path, { version: 1, slug: 'rasa-baru' })).status).toBe(422)
    expect(
      (await send('PATCH', path, { version: 1, slug: 'original', name: 'Nama baru' })).status,
    ).toBe(200)
    expect(await (await get(path)).json()).toMatchObject({
      name: 'Nama baru',
      slug: 'original',
      version: 2,
    })
    expect((await send('DELETE', path, { version: 2 })).status).toBe(200)
    expect((await send('POST', '/api/products', { ...product, slug: 'original' })).status).toBe(409)
  })

  it('menolak varian campuran, ukuran ganda, harga kosong dan foto tanpa akses', async () => {
    const { send } = await adminClient()
    for (const variants of [
      [],
      [medium, medium],
      [medium, { size: 'pending', volumeMl: null, unitPriceIdr: null }],
      [{ ...medium, unitPriceIdr: null }],
      [{ ...medium, unitPriceIdr: -1 }],
    ]) {
      expect((await send('POST', '/api/products', { ...product, variants })).status).toBe(422)
    }
    expect(
      (await send('PATCH', '/api/products/original', { version: 1, photoId: 'unknown' })).status,
    ).toBe(422)
    expect(
      await env.DB.prepare("SELECT version FROM products WHERE id='original'").first('version'),
    ).toBe(1)
    expect(await env.DB.prepare('SELECT count(*) n FROM audit_log').first('n')).toBe(0)
  })

  it('menjaga harga pesanan lama saat dua tab mengedit versi yang sama', async () => {
    const client = await adminClient()
    expect((await order(client, 1, 50)).status).toBe(201)
    const edits = await Promise.all(
      [6000, 7000].map((unitPriceIdr) =>
        client.send('PATCH', '/api/products/original', {
          version: 1,
          variants: [{ ...medium, unitPriceIdr }],
        }),
      ),
    )
    expect(edits.map((x) => x.status).sort()).toEqual([200, 409])
    const live = await snapshot(client)
    expect(live.catalogVersion).toBe(2)
    expect(live.variants.filter((v) => v.productId === 'original')).toHaveLength(1)
    expect([6000, 7000]).toContain(
      live.variants.find((v) => v.id === 'original-medium')?.unitPriceIdr,
    )
    expect(
      await env.DB.prepare('SELECT unit_price_idr FROM order_items').first('unit_price_idr'),
    ).toBe(5000)
    expect((await order(client, 1, 50)).status).toBe(409)
    expect(
      await env.DB.prepare("SELECT count(*) n FROM audit_log WHERE entity='product'").first('n'),
    ).toBe(1)
  })

  it('memindahkan varian belum pasti ke arsip saat ukuran diterbitkan', async () => {
    const client = await adminClient()
    const patch = await client.send('PATCH', '/api/products/leci', {
      version: 1,
      variants: [medium],
    })
    expect(patch.status).toBe(200)
    const leci = (await snapshot(client)).variants.filter((v) => v.slug === 'leci')
    expect(leci).toMatchObject([{ size: 'medium', unitPriceIdr: 5000 }])
    expect(
      await env.DB.prepare(
        "SELECT archived_at FROM product_variants WHERE id='leci-pending'",
      ).first('archived_at'),
    ).toBeTypeOf('number')
  })

  it('menayangkan promo dan foto hanya pada periode aktif setelah penerbitan', async () => {
    const client = await adminClient()
    const { ownerId, send, get, publicFetch } = client
    await photo(ownerId)
    const now = Math.floor(Date.now() / 1000)
    const promo = {
      title: 'Promo uji',
      description: 'Keterangan uji',
      published: false,
      startsAt: now - 60,
      endsAt: now + 3600,
      photoId: 'foto-1',
    }
    const create = await send('POST', '/api/promotions', promo)
    expect(create.status).toBe(201)
    const { id } = await create.json<{ id: string }>()
    const path = '/api/promotions/' + id
    expect((await snapshot(client)).promotions).toEqual([])
    expect(await (await get('/api/promotions')).json()).toMatchObject({ promotions: [promo] })
    expect((await send('PATCH', path, { version: 1, startsAt: promo.endsAt })).status).toBe(422)
    expect((await send('PATCH', path, { version: 1, published: true })).status).toBe(200)
    expect((await snapshot(client)).promotions).toEqual([
      { title: promo.title, description: promo.description, photoId: 'foto-1' },
    ])
    expect((await publicFetch('/api/media/foto-1')).status).toBe(200)
    expect((await send('PATCH', path, { version: 2, startsAt: now + 900 })).status).toBe(200)
    expect((await snapshot(client)).promotions).toEqual([])
    expect((await publicFetch('/api/media/foto-1')).status).toBe(404)
    expect((await send('DELETE', path, { version: 2 })).status).toBe(409)
    expect((await send('DELETE', path, { version: 3 })).status).toBe(200)
    expect((await get(path)).status).toBe(404)
  })

  it('mewajibkan verifikasi ulang dan audit saat kontak diubah', async () => {
    const client = await adminClient()
    const path = '/api/settings'
    const current = await (await client.get(path)).json<Settings>()
    const value = { ...current, whatsappNumber: '6280000000000', location: 'Lokasi uji' }
    expect((await client.send('PATCH', path, value)).status).toBe(422)
    expect(
      (await client.send('PATCH', path, { ...value, confirmWhatsappNumber: null })).status,
    ).toBe(422)
    expect(
      (await client.send('PATCH', path, { ...value, confirmWhatsappNumber: value.whatsappNumber }))
        .status,
    ).toBe(200)
    expect((await client.send('PATCH', path, current)).status).toBe(409)
    expect(await snapshot(client)).toMatchObject({
      whatsappNumber: value.whatsappNumber,
      location: value.location,
    })
    expect(
      await env.DB.prepare(
        "SELECT action, actor_id FROM audit_log WHERE entity='settings'",
      ).first(),
    ).toEqual({
      action: 'changeContact',
      actor_id: client.ownerId,
    })
    const removal = { ...value, version: 2, whatsappNumber: null }
    expect((await client.send('PATCH', path, removal)).status).toBe(422)
    expect(
      (await client.send('PATCH', path, { ...removal, confirmWhatsappNumber: null })).status,
    ).toBe(200)
    expect(await snapshot(client)).toMatchObject({ whatsappNumber: null })
  })

  it('menerapkan aturan terbit pada permintaan baru dan memisahkan perubahan FAQ dari jam buka', async () => {
    const client = await adminClient()
    const { get, send } = client
    const old = await (await get('/api/policies')).json<Policies>()
    const settings = await (await get('/api/settings')).json<Settings>()
    const faq = [
      { question: 'Apakah bisa diantar?', answer: 'Sesuai ketentuan toko.', pending: true },
    ]
    const value = { ...old, policies: { ...old.policies, minimumMedium: 60 }, faq }
    expect((await send('PATCH', '/api/policies', value)).status).toBe(200)
    expect((await send('PATCH', '/api/policies', old)).status).toBe(409)
    expect((await order(client, 1, 50)).status).toBe(409)
    expect((await order(client, 2, 50)).status).toBe(422)
    expect((await order(client, 2, 60)).status).toBe(201)
    expect((await send('PATCH', '/api/settings', { ...settings, opensAt: '07:00' })).status).toBe(
      200,
    )
    expect(await snapshot(client)).toMatchObject({
      policyVersion: 2,
      policies: { minimumMedium: 60 },
      faq,
      opensAt: '07:00',
    })
  })
})
