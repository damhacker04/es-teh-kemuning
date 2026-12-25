import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { D1Catalog } from '../../src/modules/catalog/adapters/d1-catalog'
import { D1Orders } from '../../src/modules/orders/adapters/d1-orders'
import { quoteOrder } from '../../src/modules/orders/domain/quote'
import type { OrderInput } from '../../src/modules/orders/domain/types'
import { D1Payments } from '../../src/modules/payments/adapters/d1-payments'
import { D1Reports } from '../../src/modules/reports/adapters/d1-reports'

// Setiap pengujian memakai D1 lokal yang telah dimigrasikan, tanpa data produksi.
async function prepareOrder() {
  const catalog = await new D1Catalog(env.DB).load()
  const input: OrderInput = {
    items: [
      { variantId: 'original-medium', qty: 30 },
      { variantId: 'hijau-medium', qty: 20 },
    ],
    purpose: 'acara',
    delivery: 'ambil',
    neededOn: '2027-01-03',
    notes: '',
    catalogVersion: catalog.catalogVersion,
    policyVersion: catalog.policyVersion,
  }
  const quote = quoteOrder(input, catalog.variants, '2026-12-30')
  const writer = new D1Orders(env.DB)
  const save = () => writer.createOnce(input, quote, 'permintaan-1', 'isi-1')
  return { input, quote, writer, save }
}

async function rowCounts() {
  return env.DB.prepare(
    `
    SELECT (SELECT count(*) FROM orders) AS orders,
           (SELECT count(*) FROM order_items) AS items,
           (SELECT count(*) FROM order_events) AS events
  `,
  ).first()
}

describe('D1 · migrasi dan pembuatan pesanan', () => {
  it('menerbitkan delapan rasa, dua belas varian, dan enam harga tertunda', async () => {
    const catalog = new D1Catalog(env.DB)
    const snapshot = await catalog.load()
    expect(snapshot).toMatchObject({ catalogVersion: 1, policyVersion: 1 })
    expect(new Set(snapshot.variants.map((item) => item.slug)).size).toBe(8)
    expect(snapshot.variants).toHaveLength(12)
    const pending = snapshot.variants.filter((item) => item.size === 'pending')
    expect(pending).toHaveLength(6)
    expect(pending.every((item) => item.unitPriceIdr === null && item.volumeMl === null)).toBe(true)
    expect(snapshot.variants).toContainEqual({
      id: 'original-medium',
      productId: 'original',
      productName: 'Es Teh Original',
      slug: 'original',
      size: 'medium',
      unitPriceIdr: 5000,
      volumeMl: 540,
    })
    await env.DB.prepare(
      "UPDATE products SET archived_at = unixepoch() WHERE id = 'original'",
    ).run()
    expect((await catalog.load()).variants).toHaveLength(9)
  })

  it('menyimpan satu transaksi untuk dua klik dan menolak isi berbeda pada kunci sama', async () => {
    const { save, writer, input, quote } = await prepareOrder()
    const results = await Promise.all([save(), save()])
    const saved = await writer.findByKey('permintaan-1')
    expect(saved?.reference).toMatch(/^D17-[A-Z2-9]{6}$/)
    expect(saved?.fingerprint).toBe('isi-1')
    expect(results).toContainEqual({ kind: 'created', reference: saved?.reference })
    expect(results).toContainEqual({ kind: 'replayed', reference: saved?.reference })
    const changed = { ...input, notes: 'Mohon es dipisah' }
    expect(await writer.createOnce(changed, quote, 'permintaan-1', 'isi-2')).toEqual({
      kind: 'keyConflict',
    })
    expect(await rowCounts()).toEqual({ orders: 1, items: 2, events: 1 })
    expect(await env.DB.prepare('SELECT status, version FROM order_events').first()).toEqual({
      status: 'requested',
      version: 1,
    })
  })

  it.each([
    ['katalog', 'UPDATE site_settings SET catalog_version = catalog_version + 1'],
    ['kebijakan', 'UPDATE site_settings SET policy_version = policy_version + 1'],
  ])('menolak revisi %s yang berubah setelah perhitungan', async (_, update) => {
    const { save } = await prepareOrder()
    await env.DB.prepare(update).run()
    expect(await save()).toEqual({ kind: 'catalogChanged' })
    expect(await rowCounts()).toEqual({ orders: 0, items: 0, events: 0 })
  })

  it('membatalkan seluruh batch jika varian kedua berubah saat harga diperiksa', async () => {
    const { save, quote } = await prepareOrder()
    const second = quote.items[1]
    if (!second) throw new Error('Perlu dua varian untuk memeriksa rollback')
    await env.DB.prepare('UPDATE product_variants SET unit_price_idr = 6000 WHERE id = ?')
      .bind(second.id)
      .run()
    expect(await save()).toEqual({ kind: 'catalogChanged' })
    expect(await rowCounts()).toEqual({ orders: 0, items: 0, events: 0 })
  })
})

describe('D1 · saldo dan periode WIB', () => {
  it('memisahkan DP dan pelunasan lintas bulan dari satu penjualan selesai', async () => {
    const { save } = await prepareOrder()
    const reports = new D1Reports(env.DB)
    const payments = new D1Payments(env.DB)
    expect(await reports.monthly('2027-01')).toMatchObject({ completedOrders: 0, netCashIdr: 0 })
    expect((await save()).kind).toBe('created')
    const order = await env.DB.prepare('SELECT id FROM orders').first<{ id: string }>()
    if (!order) throw new Error('Pesanan uji tidak tersimpan')
    const { id } = order
    const deposit = Date.parse('2026-12-31T16:59:59Z') / 1000
    const settlement = deposit + 1 // 1 Januari 2027 pukul 00.00 WIB
    const completion = Date.parse('2027-01-03T03:00:00Z') / 1000
    const receipt = env.DB.prepare(`
      INSERT INTO payments (id, order_id, type, amount_idr, merchant_reference, actor_id, paid_at)
      VALUES (?, ?, ?, 125000, ?, 'owner-test', ?)
    `)
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO admins (id, access_subject, display_name, role)
        VALUES ('owner-test', 'local-test', 'Pemilik uji', 'owner')
      `),
      env.DB.prepare(
        `
        UPDATE orders SET status = 'confirmed', version = 2, final_amount_idr = 250000,
          shipping_idr = 0, deposit_due_idr = 125000 WHERE id = ?
      `,
      ).bind(id),
      receipt.bind('dp', id, 'deposit', 'qr-dp', deposit),
    ])
    expect(await payments.balance(id)).toMatchObject({
      paymentStatus: 'partial',
      balanceIdr: 125000,
    })
    expect(await payments.outstanding()).toEqual({ openOrders: 1, outstandingIdr: 125000 })
    await env.DB.batch([
      receipt.bind('sisa', id, 'settlement', 'qr-lunas', settlement),
      env.DB.prepare("UPDATE orders SET status = 'preparing', version = 3 WHERE id = ?").bind(id),
      env.DB.prepare("UPDATE orders SET status = 'ready', version = 4 WHERE id = ?").bind(id),
      env.DB.prepare(
        `
        UPDATE orders SET status = 'completed', version = 5, completed_at = ? WHERE id = ?
      `,
      ).bind(completion, id),
    ])
    expect(await payments.balance(id)).toMatchObject({ paymentStatus: 'paid', balanceIdr: 0 })
    expect(await payments.outstanding()).toEqual({ openOrders: 0, outstandingIdr: 0 })
    expect(await reports.monthly('2026-12')).toMatchObject({
      completedOrders: 0,
      salesIdr: 0,
      netCashIdr: 125000,
    })
    expect(await reports.monthly('2027-01')).toEqual({
      monthWib: '2027-01',
      completedOrders: 1,
      salesIdr: 250000,
      receivedIdr: 125000,
      refundsIdr: 0,
      adjustmentsIdr: 0,
      netCashIdr: 125000,
    })
  })
})
