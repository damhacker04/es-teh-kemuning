import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ReportOverview } from '../../src/contracts/report-view'
import production from '../../src/server/worker'
import { adminClient, adminOrigin } from './admin-client'

const jan = Date.parse('2025-12-31T17:00:00Z') / 1000
const day = 86400
const path = '/api/reports/overview'
type Client = Awaited<ReturnType<typeof adminClient>>

async function overview(client: Client, period: string) {
  const response = await client.get(path + '?period=' + period)
  expect(response.status).toBe(200)
  return response.json<ReportOverview>()
}

async function order(id: string) {
  const db = env.DB
  await db.batch([
    db
      .prepare(
        `INSERT INTO orders(
      id,reference,idempotency_key,request_fingerprint,catalog_version,policy_version,
      purpose,delivery,needed_on,created_at)
      SELECT ?1,?2,?1,'test',catalog_version,policy_version,'acara','antar','2026-01-03',?3
      FROM site_settings`,
      )
      .bind(id, 'D17-00000' + id.toUpperCase(), jan - 100),
    db
      .prepare(
        `INSERT INTO order_items(id,order_id,variant_id,product_name,size,volume_ml,unit_price_idr,qty)
      VALUES (?1 || '-a',?1,'original-medium','Es Teh Original','medium',540,5000,30),
             (?1 || '-b',?1,'hijau-medium','Es Teh Hijau','medium',540,5000,20)`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE orders SET status='confirmed',version=2,shipping_idr=5000,
      final_amount_idr=255000,deposit_due_idr=125000 WHERE id=?`,
      )
      .bind(id),
  ])
}

async function complete(id: string, at: number) {
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET status='preparing',version=version+1 WHERE id=?").bind(id),
    env.DB.prepare("UPDATE orders SET status='ready',version=version+1 WHERE id=?").bind(id),
    env.DB.prepare(
      "UPDATE orders SET status='completed',version=version+1,completed_at=? WHERE id=?",
    ).bind(at, id),
  ])
}

async function create(client: Client, url: string, input: object) {
  const response = await client.send('POST', url, input)
  const body = await response.json<{ id: string }>()
  expect(response.status, JSON.stringify(body)).toBe(201)
  return body.id
}

const deposit = {
  type: 'deposit',
  merchantVerified: true,
  merchantReference: 'QR-DP',
  version: 2,
  amountIdr: 125000,
  paidAt: jan - 1,
}
const expense = { category: 'ingredients', amountIdr: 30000, spentAt: jan, note: 'Bahan teh' }

describe('Laporan pemilik', () => {
  it('menyamakan kas bersih dasbor dan laporan hari ini setelah pengeluaran dan pembatalan', async () => {
    const client = await adminClient()
    const now = Math.floor(Date.now() / 1000)
    const today = new Date((now + 7 * 3600) * 1000).toISOString().slice(0, 10)
    const id = await create(client, '/api/expenses', { ...expense, spentAt: now })
    async function verify(expected: number) {
      const dashboard = await (await client.get('/api/dashboard')).json()
      expect(dashboard).toMatchObject({ date: today, cashIdr: expected })
      expect((await overview(client, today)).totals.netCashIdr).toBe(expected)
      const cashflow = await (await client.get('/api/reports/cashflow')).json()
      expect(cashflow).toMatchObject({ netCashIdr: 0 })
    }
    await verify(-30000)
    await create(client, '/api/expenses/' + id + '/void', { reason: 'Pembelian dicatat dua kali' })
    await verify(0)
  })

  it('membatasi akses, menolak kueri keliru dan menyediakan tren kosong yang lengkap', async () => {
    const client = await adminClient()
    const anonymous = await production.fetch(new Request(adminOrigin + path), client.bindings)
    expect(anonymous.status).toBe(401)
    expect((await client.publicFetch(path)).status).toBe(404)
    expect((await client.send('POST', path, {})).status).toBe(405)
    const response = await client.get(path)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.json()).toMatchObject({
      period: expect.stringMatching(/^\d{4}-\d{2}$/),
      page: 1,
      limit: 5,
      total: 0,
      rows: [],
      categories: [],
      totals: {
        completedOrders: 0,
        cups: 0,
        salesIdr: 0,
        netCashIdr: 0,
        expensesIdr: 0,
        estimatedProfitIdr: 0,
      },
    })
    const empty = await overview(client, '2024-02')
    expect(empty.trend).toHaveLength(29)
    expect(empty.trend.at(-1)).toMatchObject({
      key: '2024-02-29',
      receipts: 0,
      outflowsIdr: 0,
      expenseCount: 0,
    })
    for (const invalid of [
      'period=2026-02-29',
      'period=2026-13',
      'period=2026-01-01T00%3A00',
      'period=',
      'page=0',
      'limit=101',
      'month=2026-01',
      'scope=all',
    ]) {
      expect((await client.get(path + '?' + invalid)).status, invalid).toBe(422)
    }
  })

  it('menghitung omzet saat selesai, dua rasa dan dua penerimaan lintas tahun tanpa menggandakan nilai', async () => {
    const client = await adminClient()
    await order('a')
    const url = '/api/orders/a/payments'
    await create(client, url, deposit)
    await create(client, url, {
      ...deposit,
      type: 'settlement',
      version: 3,
      merchantReference: 'QR-LUNAS',
      paidAt: jan + day,
      amountIdr: 130000,
    })
    await complete('a', jan + 2 * day)
    await create(client, '/api/expenses', { ...expense, spentAt: jan - 1, amountIdr: 5000 })
    await create(client, '/api/expenses', expense)
    await create(client, '/api/expenses', { ...expense, amountIdr: 12000, spentAt: jan + day - 1 })
    await create(client, '/api/expenses', {
      ...expense,
      category: 'packaging',
      amountIdr: 3000,
      spentAt: jan + day,
    })
    const wrong = await create(client, '/api/expenses', {
      ...expense,
      category: 'other',
      amountIdr: 500000,
    })
    await create(client, '/api/expenses/' + wrong + '/void', { reason: 'Salah ketik' })

    const dec = await overview(client, '2025')
    expect(dec.totals).toMatchObject({
      salesIdr: 0,
      receipts: 1,
      receivedIdr: 125000,
      expensesIdr: 5000,
      netCashIdr: 120000,
      estimatedProfitIdr: -5000,
    })
    expect(dec.trend[11]).toMatchObject({ key: '2025-12', receipts: 1, netCashIdr: 120000 })
    expect(dec.rows).toEqual([])
    const monthly = await overview(client, '2026-01')
    expect(monthly.totals).toEqual({
      completedOrders: 1,
      cups: 50,
      salesIdr: 255000,
      receipts: 1,
      receivedIdr: 130000,
      refundsIdr: 0,
      adjustmentsIdr: 0,
      expensesIdr: 45000,
      expenseCount: 3,
      outflowsIdr: 45000,
      netCashIdr: 85000,
      estimatedProfitIdr: 210000,
    })
    expect(monthly.trend[0]).toMatchObject({ key: '2026-01-01', salesIdr: 0, netCashIdr: -42000 })
    expect(monthly.trend[1]).toMatchObject({ key: '2026-01-02', salesIdr: 0, netCashIdr: 127000 })
    expect(monthly.trend[2]).toMatchObject({ key: '2026-01-03', salesIdr: 255000, netCashIdr: 0 })
    expect(monthly.categories).toEqual([
      { category: 'ingredients', amountIdr: 42000, count: 2 },
      { category: 'packaging', amountIdr: 3000, count: 1 },
    ])
    expect(monthly.rows).toMatchObject([
      {
        orderId: 'a',
        reference: 'D17-00000A',
        finalAmountIdr: 255000,
        shippingIdr: 5000,
        completedAt: jan + 2 * day,
        netPaidIdr: 255000,
        balanceIdr: 0,
        paymentCount: 2,
        cups: 50,
        payments: [
          { type: 'settlement', paidAt: jan + day, amountIdr: 130000 },
          { type: 'deposit', paidAt: jan - 1, amountIdr: 125000 },
        ],
      },
    ])
    expect(JSON.stringify(monthly)).not.toContain('QR-LUNAS')
    expect(JSON.stringify(monthly)).not.toContain('Bahan teh')
    const daily = await overview(client, '2026-01-01')
    expect(daily.trend).toHaveLength(24)
    expect(daily.trend[0]).toMatchObject({ key: '00', expensesIdr: 30000 })
    expect(daily.trend[23]).toMatchObject({ key: '23', expensesIdr: 12000 })
    expect(daily.totals).toMatchObject({ receipts: 0, expensesIdr: 42000, expenseCount: 2 })
    expect((await overview(client, '2026')).totals).toEqual(monthly.totals)
  })

  it('memisahkan pengembalian, koreksi dan biaya pada pesanan batal dari omzet dan saldo aktif', async () => {
    const client = await adminClient()
    await order('a')
    await order('b')
    const url = '/api/orders/a/payments'
    const id = await create(client, url, deposit)
    await env.DB.prepare("UPDATE orders SET status='cancelled',version=4 WHERE id='a'").run()
    const refund = {
      type: 'refund',
      merchantVerified: true,
      paidAt: jan,
      amountIdr: -120000,
      relatedPaymentId: id,
      version: 4,
      reason: 'Batal',
    }
    const refundId = await create(client, url, refund)
    await create(client, url, {
      ...refund,
      type: 'adjustment',
      relatedPaymentId: refundId,
      version: 5,
      amountIdr: 15000,
      paidAt: jan + 1,
    })
    await create(client, '/api/expenses', expense)
    const data = await overview(client, '2026-01')
    expect(data.totals).toMatchObject({
      completedOrders: 0,
      salesIdr: 0,
      expensesIdr: 30000,
      receivedIdr: 0,
      refundsIdr: -120000,
      adjustmentsIdr: 15000,
      outflowsIdr: 150000,
      netCashIdr: -135000,
      estimatedProfitIdr: -30000,
    })
    expect(data.balances).toMatchObject({
      openOrders: 1,
      outstandingIdr: 255000,
      cancelledOrders: 1,
      cancelledIdr: 20000,
    })
    expect((await overview(client, '2024')).balances).toEqual(data.balances)
    expect(data.rows).toEqual([])
  })

  it('mempertahankan total lintas halaman dan membatasi rincian ke sepuluh transaksi terbaru tiap pesanan', async () => {
    const client = await adminClient()
    await order('a')
    await order('b')
    for (let i = 0; i < 11; i++)
      await create(client, '/api/orders/b/payments', {
        ...deposit,
        merchantReference: 'QR-' + i,
        version: 2 + i,
        amountIdr: 1000,
        paidAt: jan + i,
      })
    await complete('a', jan + 30)
    await complete('b', jan + 30)
    const first = await overview(client, '2026&limit=1')
    const second = await overview(client, '2026&page=2&limit=1')
    expect(first.total).toBe(2)
    expect(first.totals).toMatchObject({
      salesIdr: 510000,
      completedOrders: 2,
      cups: 100,
      receivedIdr: 11000,
    })
    expect(first.rows[0]).toMatchObject({
      orderId: 'b',
      paymentCount: 11,
      netPaidIdr: 11000,
      balanceIdr: 244000,
    })
    expect(first.rows[0]?.payments).toHaveLength(10)
    expect(first.rows[0]?.payments[0]?.paidAt).toBe(jan + 10)
    expect(first.rows[0]?.payments.at(-1)?.paidAt).toBe(jan + 1)
    expect(second.totals).toEqual(first.totals)
    expect(second.rows).toMatchObject([
      { orderId: 'a', paymentCount: 0, payments: [], balanceIdr: 255000 },
    ])
    expect((await overview(client, '2026&page=3&limit=1')).rows).toEqual([])
  })

  it('tidak mengirim angka yang kehilangan presisi ketika beberapa bulan aman dijumlahkan', async () => {
    const client = await adminClient()
    await order('a')
    await order('b')
    await create(client, '/api/orders/a/payments', {
      ...deposit,
      amountIdr: Number.MAX_SAFE_INTEGER,
      paidAt: jan,
    })
    await create(client, '/api/orders/b/payments', {
      ...deposit,
      merchantReference: 'QR-B',
      amountIdr: 1,
      paidAt: jan + 31 * day,
    })
    expect((await overview(client, '2026-01')).totals.receivedIdr).toBe(Number.MAX_SAFE_INTEGER)
    expect((await overview(client, '2026-02')).totals.receivedIdr).toBe(1)
    expect((await client.get(path + '?period=2026')).status).toBe(503)
  })
})
