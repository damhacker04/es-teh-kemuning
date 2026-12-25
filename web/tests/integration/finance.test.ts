import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { D1Payments } from '../../src/modules/payments/adapters/d1-payments'
import { adminClient } from './admin-client'

const before = Date.parse('2025-12-31T16:59:59Z') / 1000
const after = before + 1
const deposit = {
  type: 'deposit',
  version: 2,
  amountIdr: 125000,
  merchantReference: 'qris-a',
  merchantVerified: true,
  paidAt: before,
}
const path = '/api/orders/a/payments'

async function order(id = 'a', confirmed = true) {
  const db = env.DB
  await db.batch([
    db
      .prepare(
        `INSERT INTO orders (id,reference,idempotency_key,request_fingerprint,catalog_version,policy_version,purpose,delivery,needed_on,created_at)
      SELECT ?, ?, ?, 'test', catalog_version, policy_version, 'acara','ambil','2026-01-04',?
      FROM site_settings`,
      )
      .bind(id, 'D17-00000' + id.toUpperCase(), id, before - 100),
    db
      .prepare(
        `INSERT INTO order_items(id,order_id,variant_id,product_name,size,volume_ml,unit_price_idr,qty)
      VALUES (?,?,'original-medium','Es Teh Original','medium',540,5000,50)`,
      )
      .bind(id, id),
  ])
  if (confirmed)
    await db
      .prepare(
        `UPDATE orders SET status='confirmed',version=2,shipping_idr=0,final_amount_idr=250000,deposit_due_idr=125000 WHERE id=?`,
      )
      .bind(id)
      .run()
}

async function counts() {
  return env.DB.prepare(
    `SELECT (SELECT count(*) FROM payments) payments,
    (SELECT count(*) FROM order_events) events,(SELECT count(*) FROM audit_log) audit,
    (SELECT version FROM orders WHERE id='a') version`,
  ).first()
}

async function responseBody(response: Response, status = 200) {
  const body = await response.json()
  expect(response.status, JSON.stringify(body)).toBe(status)
  return body
}

describe('Buku mutasi merchant', () => {
  it('menolak penerimaan sebelum konfirmasi, nominal tidak aman dan mutasi tanpa pemeriksaan', async () => {
    const { get, send } = await adminClient()
    expect((await get(path)).status).toBe(404)
    await order('a', false)
    expect((await send('POST', path, { ...deposit, version: 1 })).status).toBe(409)
    for (const changes of [
      { merchantVerified: false },
      { merchantReference: '' },
      { amountIdr: 0.01 },
      { amountIdr: Number.MAX_SAFE_INTEGER + 1 },
      { paidAt: Math.floor(Date.now() / 1000) + 60 },
      { actorId: 'pilihan-browser' },
    ]) {
      expect((await send('POST', path, { ...deposit, version: 1, ...changes })).status).toBe(422)
    }
    expect(await counts()).toEqual({ payments: 0, events: 0, audit: 0, version: 1 })
  })

  it('membatalkan perubahan versi, entri dan peristiwa bila pencatatan audit gagal', async () => {
    const { send } = await adminClient()
    await order()
    await env.DB.prepare(
      `CREATE TRIGGER fail_audit BEFORE INSERT ON audit_log
      BEGIN SELECT RAISE(ABORT,'ACTOR_REVOKED'); END`,
    ).run()
    expect((await send('POST', path, deposit)).status).toBe(403)
    expect(await counts()).toEqual({ payments: 0, events: 0, audit: 0, version: 2 })
  })

  it('meringkas setiap pesanan lintas halaman dengan batas bulan WIB dan tanpa mengubah transaksi asal', async () => {
    const { send, get } = await adminClient()
    const reader = new D1Payments(env.DB)
    await order()
    await order('b')
    expect(await reader.history('a', 1, 1, '2026-01')).toMatchObject({
      receivedCount: 0,
      total: 0,
      monthNetIdr: 0,
      payments: [],
    })
    const receipt = await send('POST', path, deposit)
    const { id } = await receipt.json<{ id: string }>()
    await responseBody(
      await send('POST', '/api/orders/b/payments', {
        ...deposit,
        paidAt: after,
        merchantReference: 'QRIS-B',
      }),
      201,
    )
    await responseBody(
      await send('POST', path, {
        ...deposit,
        type: 'settlement',
        version: 3,
        paidAt: after,
        merchantReference: 'QRIS-SISA',
      }),
      201,
    )
    const revision = {
      type: 'adjustment',
      merchantVerified: true,
      paidAt: after + 1,
      amountIdr: -5000,
      version: 4,
      relatedPaymentId: id,
      reason: 'Salah nominal',
    }
    await responseBody(await send('POST', path, revision), 201)
    await responseBody(
      await send('POST', path, {
        ...revision,
        version: 5,
        amountIdr: 2000,
        paidAt: after + 2,
      }),
      201,
    )
    const original = {
      id,
      type: 'deposit',
      amountIdr: 125000,
      correctedIdr: 122000,
      refundableIdr: 122000,
      availableIdr: 122000,
      relatedReference: null,
    }
    expect(await reader.history('a', 4, 1, '2025-12')).toMatchObject({
      receivedCount: 2,
      total: 4,
      monthWib: '2025-12',
      monthNetIdr: 125000,
      netPaidIdr: 247000,
      balanceIdr: 3000,
      payments: [original],
    })
    expect(await reader.history('a', 1, 1, '2026-01')).toMatchObject({
      receivedCount: 2,
      total: 4,
      monthNetIdr: 122000,
      monthWib: '2026-01',
      payments: [
        { type: 'adjustment', amountIdr: 2000, availableIdr: null, relatedReference: 'QRIS-A' },
      ],
    })
    expect(await responseBody(await get(path + '?page=4&limit=1'))).toMatchObject({
      receivedCount: 2,
      monthWib: expect.stringMatching(/^\d{4}-\d{2}$/),
      payments: [original],
    })
    await expect(reader.history('a', 1, 1, '2026-13')).rejects.toThrow('Bulan WIB tidak valid')
  })

  it('menampilkan sisa dana asal setelah koreksi pengembalian berulang pada pesanan batal', async () => {
    const { send } = await adminClient()
    const reader = new D1Payments(env.DB)
    await order()
    const { id } = await (await send('POST', path, deposit)).json<{ id: string }>()
    await env.DB.prepare("UPDATE orders SET status='cancelled',version=4 WHERE id='a'").run()
    const refund = {
      type: 'refund',
      amountIdr: -120000,
      relatedPaymentId: id,
      reason: 'Pesanan batal',
      version: 4,
      merchantReference: 'QRIS-R',
      merchantVerified: true,
      paidAt: after,
    }
    const { id: returned } = await (await send('POST', path, refund)).json<{ id: string }>()
    const adjustment = {
      type: 'adjustment',
      amountIdr: 10000,
      relatedPaymentId: returned,
      reason: 'Koreksi pengembalian',
      version: 5,
      merchantVerified: true,
      paidAt: after + 1,
    }
    await responseBody(await send('POST', path, adjustment), 201)
    const final = { ...adjustment, version: 6, amountIdr: -2000, paidAt: after + 2 }
    const key = crypto.randomUUID()
    const saved = await responseBody(await send('POST', path, final, key), 201)
    expect(await responseBody(await send('POST', path, final, key))).toEqual(saved)
    const summary = {
      version: 7,
      status: 'cancelled',
      balanceIdr: null,
      netPaidIdr: 13000,
      receivedCount: 1,
      monthNetIdr: -112000,
      total: 4,
    }
    expect(await reader.history('a', 1, 1, '2026-01')).toMatchObject({
      ...summary,
      payments: [{ type: 'adjustment', relatedReference: 'QRIS-R', availableIdr: null }],
    })
    expect(await reader.history('a', 3, 1, '2026-01')).toMatchObject({
      ...summary,
      payments: [
        {
          type: 'refund',
          amountIdr: -120000,
          correctedIdr: -112000,
          refundableIdr: null,
          availableIdr: 13000,
          relatedReference: 'QRIS-A',
        },
      ],
    })
    expect(await reader.history('a', 4, 1, '2026-01')).toMatchObject({
      ...summary,
      payments: [
        { type: 'deposit', correctedIdr: 125000, refundableIdr: 13000, availableIdr: 13000 },
      ],
    })
    expect(await reader.history('a', 5, 1, '2026-01')).toMatchObject({ ...summary, payments: [] })
  })

  it('dua pengiriman paralel satu kunci menghasilkan satu entri, satu versi dan satu audit', async () => {
    const { get, send, ownerId } = await adminClient()
    await order()
    const key = crypto.randomUUID()
    const responses = await Promise.all([
      send('POST', path, deposit, key),
      send('POST', path, deposit, key),
    ])
    expect(responses.map((r) => r.status).sort()).toEqual([200, 201])
    const saved = await responses[0]!.json<{ id: string }>()
    expect(await responses[1]!.json()).toEqual(saved)
    expect(await responseBody(await get(path))).toMatchObject({
      version: 3,
      total: 1,
      balanceIdr: 125000,
      payments: [
        { id: saved.id, actorId: ownerId, merchantReference: 'QRIS-A', refundableIdr: 125000 },
      ],
    })
    expect((await send('POST', path, { ...deposit, amountIdr: 1000 }, key)).status).toBe(409)
    const other = await adminClient()
    expect((await other.send('POST', path, deposit, key)).status).toBe(409)
    expect(
      (await send('POST', path, { ...deposit, version: 3, merchantReference: ' QRIS-A ' })).status,
    ).toBe(409)
    expect(await counts()).toEqual({ payments: 1, events: 1, audit: 1, version: 3 })
    expect(
      await env.DB.prepare('SELECT action,actor_id,entity_id FROM audit_log').first(),
    ).toMatchObject({
      action: 'payment.deposit',
      actor_id: ownerId,
      entity_id: saved.id,
    })
  })

  it('mempertahankan riwayat saat REPLACE memakai indeks unik dan menolak refund yang melampaui dana di D1', async () => {
    const { ownerId, send } = await adminClient()
    await order()
    const key = crypto.randomUUID()
    const { id } = await (await send('POST', path, deposit, key)).json<{ id: string }>()
    const replace = env.DB.prepare(`INSERT OR REPLACE INTO payments
      (id,order_id,order_version,operation_key,type,amount_idr,merchant_reference,actor_id,paid_at)
      VALUES ('pengganti','a',?,?,'deposit',1,?,?,?)`)
    await expect(replace.bind(3, 'lain', 'kedua', ownerId, after).run()).rejects.toThrow(
      'WRITE_CONFLICT',
    )
    await expect(replace.bind(4, key, 'kedua', ownerId, after).run()).rejects.toThrow(
      'WRITE_CONFLICT',
    )
    await expect(replace.bind(4, 'lain', ' qris-a ', ownerId, after).run()).rejects.toThrow(
      'payment_reference_normalized',
    )
    await expect(
      env.DB.prepare(
        `INSERT INTO payments
       (id,order_id,type,amount_idr,actor_id,paid_at,related_payment_id,reason)
       VALUES ('batal','a','refund',-125001,?,?,?,'melebihi dana')`,
      )
        .bind(ownerId, after, id)
        .run(),
    ).rejects.toThrow('PAYMENT_LIMIT')
    expect(await env.DB.prepare('SELECT id,amount_idr FROM payments').first()).toEqual({
      id,
      amount_idr: 125000,
    })
  })

  it('menolak transaksi kedua dari versi yang sudah dipakai', async () => {
    const { send } = await adminClient()
    await order()
    const results = await Promise.all([
      send('POST', path, deposit),
      send('POST', path, { ...deposit, merchantReference: 'kedua' }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
    expect(await counts()).toEqual({ payments: 1, events: 1, audit: 1, version: 3 })
  })

  it('membatasi refund per penerimaan, memperhitungkan koreksi dan menolak rujukan pesanan lain', async () => {
    const { send, get } = await adminClient()
    await order()
    await order('b')
    const first = await send('POST', path, deposit)
    const { id } = await first.json<{ id: string }>()
    await responseBody(
      await send('POST', path, {
        ...deposit,
        type: 'settlement',
        version: 3,
        paidAt: after,
        merchantReference: 'sisa',
      }),
      201,
    )
    const change = {
      type: 'adjustment',
      paidAt: after,
      merchantVerified: true,
      amountIdr: -25000,
      relatedPaymentId: id,
      version: 4,
      reason: 'Nominal DP salah catat',
    }
    const key = crypto.randomUUID()
    await responseBody(await send('POST', path, change, key), 201)
    expect((await send('POST', path, change, key)).status).toBe(200)
    const refund = {
      ...change,
      type: 'refund',
      version: 5,
      reason: 'Pengembalian DP',
      amountIdr: -100000,
      merchantReference: 'REFUND-Q1',
    }
    for (const extra of [
      { amountIdr: 1 },
      { amountIdr: -100001 },
      { reason: '' },
      { paidAt: before - 1 },
    ]) {
      expect((await send('POST', path, { ...refund, ...extra })).status).toBe(422)
    }
    expect((await send('POST', '/api/orders/b/payments', { ...refund, version: 2 })).status).toBe(
      422,
    )
    const { id: returned } = await (await send('POST', path, refund)).json<{ id: string }>()
    expect((await send('POST', path, { ...refund, amountIdr: -1, version: 6 })).status).toBe(422)
    const correction = {
      ...change,
      relatedPaymentId: returned,
      version: 6,
      reason: 'Koreksi nominal refund',
    }
    expect((await send('POST', path, { ...correction, amountIdr: 100001 })).status).toBe(422)
    await responseBody(await send('POST', path, { ...correction, amountIdr: 15000 }), 201)
    expect(
      (
        await send('POST', path, {
          ...refund,
          amountIdr: -1,
          version: 7,
          merchantReference: ' refund-q1 ',
        })
      ).status,
    ).toBe(409)
    expect(await responseBody(await get(path + '?page=5&limit=1'))).toMatchObject({
      version: 7,
      total: 5,
      payments: [{ id, refundableIdr: 15000 }],
      netPaidIdr: 140000,
    })
    expect(
      await responseBody(await get('/api/reports/cashflow?month=2026-01&limit=1')),
    ).toMatchObject({
      receivedIdr: 125000,
      refundsIdr: -100000,
      adjustmentsIdr: -10000,
      netCashIdr: 15000,
      total: 4,
    })
    expect(await counts()).toEqual({ payments: 5, events: 5, audit: 5, version: 7 })
  })

  it('membedakan saldo pesanan batal, lebih bayar, dan tagihan aktif', async () => {
    const { send, get } = await adminClient()
    await order()
    await order('b')
    await order('c')
    const { id } = await (await send('POST', path, deposit)).json<{ id: string }>()
    await responseBody(
      await send('POST', '/api/orders/b/payments', {
        ...deposit,
        merchantReference: 'QRIS-B',
        amountIdr: 255000,
      }),
      201,
    )
    await env.DB.prepare("UPDATE orders SET status='cancelled',version=4 WHERE id='a'").run()
    expect(
      (await send('POST', path, { ...deposit, version: 4, merchantReference: 'baru' })).status,
    ).toBe(409)
    const reports = '/api/reports/balances'
    expect(await responseBody(await get(reports + '?kind=overpaid'))).toMatchObject({
      openOrders: 1,
      outstandingIdr: 250000,
      overpaidIdr: 5000,
      cancelledIdr: 125000,
      total: 1,
      rows: [{ orderId: 'b' }],
    })
    await responseBody(
      await send('POST', path, {
        version: 4,
        type: 'refund',
        amountIdr: -125000,
        merchantVerified: true,
        paidAt: after,
        relatedPaymentId: id,
        reason: 'Pesanan batal',
      }),
      201,
    )
    expect(await responseBody(await get(reports + '?kind=cancelled'))).toMatchObject({
      cancelledIdr: 0,
      total: 0,
    })
    expect(await responseBody(await get(path))).toMatchObject({ balanceIdr: null, netPaidIdr: 0 })
  })

  it('membatalkan nominal yang membuat saldo atau total bulanan lintas pesanan tidak presisi', async () => {
    const { send, get } = await adminClient()
    await order()
    await order('b')
    await responseBody(
      await send('POST', path, { ...deposit, amountIdr: Number.MAX_SAFE_INTEGER }),
      201,
    )
    expect(
      (await send('POST', path, { ...deposit, version: 3, merchantReference: 'tambahan' })).status,
    ).toBe(422)
    expect(
      (await send('POST', '/api/orders/b/payments', { ...deposit, merchantReference: 'kedua' }))
        .status,
    ).toBe(422)
    expect(await responseBody(await get('/api/reports/cashflow?month=2025-12'))).toMatchObject({
      receivedIdr: Number.MAX_SAFE_INTEGER,
      total: 1,
    })
    expect(await responseBody(await get('/api/orders/b/payments'))).toMatchObject({
      version: 2,
      netPaidIdr: 0,
    })
    await responseBody(
      await send('POST', '/api/orders/b/payments', {
        ...deposit,
        paidAt: after,
        merchantReference: 'kedua',
      }),
      201,
    )
  })

  it('merekap bulan WIB tanpa menghitung ulang penjualan saat kas masuk', async () => {
    const { send, get } = await adminClient()
    await order()
    await responseBody(await send('POST', path, deposit), 201)
    await responseBody(
      await send('POST', path, {
        ...deposit,
        version: 3,
        type: 'settlement',
        paidAt: after,
        merchantReference: 'QRIS-B',
      }),
      201,
    )
    await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status='preparing',version=5"),
      env.DB.prepare("UPDATE orders SET status='ready',version=6"),
      env.DB.prepare("UPDATE orders SET status='completed',version=7,completed_at=?").bind(
        after + 60,
      ),
    ])
    expect(await responseBody(await get('/api/reports/sales?month=2025-12'))).toMatchObject({
      completedOrders: 0,
      salesIdr: 0,
    })
    expect(await responseBody(await get('/api/reports/sales?month=2026-01'))).toMatchObject({
      completedOrders: 1,
      salesIdr: 250000,
      total: 1,
      rows: [{ orderId: 'a', finalAmountIdr: 250000 }],
    })
    expect(await responseBody(await get('/api/reports/cashflow?month=2025-12'))).toMatchObject({
      receivedIdr: 125000,
      rows: [{ type: 'deposit' }],
    })
    expect(await responseBody(await get('/api/reports/cashflow?month=2026-01'))).toMatchObject({
      receivedIdr: 125000,
      rows: [{ type: 'settlement' }],
    })
    for (const invalid of [
      'sales?limit=0',
      'cashflow?page=0',
      'sales?month=2026-13',
      'balances?kind=all',
      'sales?other=1',
    ]) {
      expect((await get('/api/reports/' + invalid)).status).toBe(422)
    }
  })
})
