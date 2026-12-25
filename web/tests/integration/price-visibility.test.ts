import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { Product, ProductInput } from '../../src/contracts/management'
import type { Variant } from '../../src/modules/orders/domain/types'
import { adminClient, publicOrigin } from './admin-client'

type Client = Awaited<ReturnType<typeof adminClient>>
type Catalog = { catalogVersion: number; policyVersion: number; variants: Variant[] }
const path = '/api/products/original'
const pending = { size: 'pending', volumeMl: null, unitPriceIdr: null } as const
const medium = { size: 'medium', volumeMl: 540, unitPriceIdr: 5000 } as const
const draft: ProductInput = {
  name: 'Teh uji',
  slug: 'teh-uji',
  displayOrder: 9,
  photoId: null,
  published: false,
  pricesPaused: true,
  variants: [medium],
}

async function storefront(client: Client, productId = 'original') {
  const response = await client.publicFetch('/api/storefront')
  expect(response.status).toBe(200)
  const catalog = await response.json<Catalog>()
  return { ...catalog, variants: catalog.variants.filter((v) => v.productId === productId) }
}

async function product(client: Client, url = path) {
  const response = await client.get(url)
  expect(response.status).toBe(200)
  return response.json<Product>()
}

function submit(client: Client, { catalogVersion, policyVersion }: Catalog, variantId: string) {
  return client.publicFetch('/api/orders?summary=1', {
    method: 'POST',
    headers: {
      Origin: publicOrigin,
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify({
      items: [{ variantId, qty: 2 }],
      purpose: 'biasa',
      delivery: 'ambil',
      neededOn: '2099-01-01',
      notes: '',
      catalogVersion,
      policyVersion,
      turnstileToken: 'checked',
    }),
  })
}

function orderedItems(reference: string) {
  return env.DB.prepare(
    `
    SELECT i.variant_id, i.size, i.volume_ml, i.unit_price_idr FROM order_items i
    JOIN orders o ON o.id=i.order_id WHERE o.reference=?
  `,
  )
    .bind(reference)
    .raw()
}

describe('Jeda harga katalog', () => {
  it('menjaga harga privat, identitas varian dan riwayat pesanan saat harga diubah lalu diaktifkan', async () => {
    const client = await adminClient()
    const initial = await storefront(client)
    const original = await product(client)
    const priced = await submit(client, initial, 'original-medium')
    expect(priced.status).toBe(201)
    const { reference } = await priced.json<{ reference: string }>()

    const patch = (version: number, changes: Partial<ProductInput>) =>
      client.send('PATCH', path, { version, ...changes })
    expect((await patch(original.version, { pricesPaused: true })).status).toBe(200)
    expect((await patch(original.version, { pricesPaused: false })).status).toBe(409)
    const paused = await product(client)
    expect(paused.pricesPaused).toBe(true)
    expect(paused.variants).toHaveLength(3)
    expect(paused.variants).toEqual(expect.arrayContaining(original.variants))
    const live = await storefront(client)
    expect(live.catalogVersion).toBe(initial.catalogVersion + 1)
    expect(live.variants).toMatchObject([pending])
    const pendingId = live.variants[0]!.id
    expect(initial.variants.map((v) => v.id)).not.toContain(pendingId)
    expect((await submit(client, initial, 'original-medium')).status).toBe(409)
    expect((await submit(client, live, 'original-medium')).status).toBe(422)

    const request = await submit(client, live, pendingId)
    expect(request.status).toBe(201)
    const pendingOrder = await request.json<{ reference: string; summary: unknown }>()
    expect(pendingOrder.summary).toMatchObject({ pendingCups: 2, mediumCups: 0, subtotalIdr: null })

    const updated = { ...medium, unitPriceIdr: 6500 }
    const variants = paused.variants.map((v) => (v.size === 'medium' ? updated : v))
    expect((await patch(paused.version, { variants })).status).toBe(200)
    const edited = await product(client)
    expect(edited.pricesPaused).toBe(true)
    expect(edited.variants).toContainEqual(updated)
    expect((await storefront(client)).variants).toEqual(live.variants)

    expect((await patch(edited.version, { pricesPaused: false })).status).toBe(200)
    const active = await storefront(client)
    expect(active.variants).toEqual(
      initial.variants.map((v) => (v.size === 'medium' ? { ...v, ...updated } : v)),
    )
    expect((await submit(client, active, pendingId)).status).toBe(422)
    expect(await orderedItems(reference)).toEqual([['original-medium', 'medium', 540, 5000]])
    expect(await orderedItems(pendingOrder.reference)).toEqual([[pendingId, 'pending', null, null]])
  })

  it('menolak penyisipan langsung di D1 meski data varian berharga masih cocok', async () => {
    const client = await adminClient()
    expect((await client.send('PATCH', path, { version: 1, pricesPaused: true })).status).toBe(200)
    const live = await storefront(client)
    const request = await submit(client, live, live.variants[0]!.id)
    expect(request.status).toBe(201)
    const { reference } = await request.json<{ reference: string }>()
    // Salin nilai persis dari tabel supaya penolakan khusus menguji jeda harga.
    await expect(
      env.DB.prepare(
        `
      INSERT INTO order_items(id,order_id,variant_id,product_name,size,volume_ml,unit_price_idr,qty)
      SELECT ?,o.id,v.id,p.name,v.size,v.volume_ml,v.unit_price_idr,1
      FROM product_variants v JOIN products p ON p.id=v.product_id CROSS JOIN orders o
      WHERE v.id='original-medium' AND v.archived_at IS NULL AND o.reference=?
    `,
      )
        .bind(crypto.randomUUID(), reference)
        .run(),
    ).rejects.toThrow('STALE_ORDER_CATALOG')
    expect(await orderedItems(reference)).toHaveLength(1)
  })

  it('menyembunyikan draf yang dijeda dan mengarsipkan semua variannya setelah terbit', async () => {
    const client = await adminClient()
    const before = await storefront(client)
    const response = await client.send('POST', '/api/products', draft)
    expect(response.status).toBe(201)
    const { id, version } = await response.json<{ id: string; version: number }>()
    const url = '/api/products/' + id
    expect(await product(client, url)).toMatchObject(draft)
    expect(await storefront(client, id)).toMatchObject({
      catalogVersion: before.catalogVersion,
      variants: [],
    })
    expect((await client.send('PATCH', url, { version, published: true })).status).toBe(200)
    const published = await storefront(client, id)
    expect(published.variants).toMatchObject([pending])
    expect((await client.send('DELETE', url, { version: version + 1 })).status).toBe(200)
    expect((await client.get(url)).status).toBe(404)
    expect((await storefront(client, id)).variants).toEqual([])
    expect(
      await env.DB.prepare(
        'SELECT count(*) n FROM product_variants WHERE product_id=? AND archived_at IS NULL',
      )
        .bind(id)
        .first('n'),
    ).toBe(0)
  })

  it('menolak jeda tanpa harga pada pembuatan maupun perubahan parsial', async () => {
    const client = await adminClient()
    const before = await storefront(client)
    expect(
      (await client.send('POST', '/api/products', { ...draft, variants: [pending] })).status,
    ).toBe(422)
    expect(
      (await client.send('PATCH', '/api/products/leci', { version: 1, pricesPaused: true })).status,
    ).toBe(422)
    expect((await storefront(client)).catalogVersion).toBe(before.catalogVersion)
    expect((await client.send('PATCH', path, { version: 1, pricesPaused: true })).status).toBe(200)
    expect((await client.send('PATCH', path, { version: 2, variants: [pending] })).status).toBe(422)
    expect((await product(client)).variants).toContainEqual(medium)
  })
})
