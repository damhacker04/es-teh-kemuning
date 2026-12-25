import { expect, it } from 'vitest'
import type { Header, OrderDetail } from '../../src/modules/orders/application/manage'
import { wibDay } from '../../src/shared/wib'
import { adminClient, publicOrigin } from './admin-client'

it('memisahkan rincian pribadi transaksi dari bukti pelanggan, audit dan ringkasan laporan', async () => {
  const { publicFetch, send, get, bindings, ownerId } = await adminClient()
  const notes = 'Pengambilan di aula Melati'
  const merchantReference = 'QRIS-UJI-4821'
  const expenseNote = 'Gula dari pemasok Kenanga'
  const key = crypto.randomUUID()
  const submit = () =>
    publicFetch('/api/orders?summary=1', {
      method: 'POST',
      headers: {
        Origin: publicOrigin,
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify({
        items: [{ variantId: 'original-medium', qty: 50 }],
        purpose: 'acara',
        delivery: 'ambil',
        neededOn: '2099-01-01',
        notes,
        catalogVersion: 1,
        policyVersion: 1,
        turnstileToken: 'checked',
      }),
    })
  const saved = await submit()
  expect(saved.status).toBe(201)
  const receipt = await saved.json<{ reference: string }>()
  expect(receipt).toMatchObject({ summary: { totalCups: 50, subtotalIdr: 250000 } })

  const list = await get('/api/orders?reference=' + receipt.reference)
  const { orders } = await list.json<{ orders: Header[] }>()
  expect(orders).toMatchObject([{ reference: receipt.reference }])
  const order = orders[0]!
  const path = '/api/orders/' + order.id
  const confirmed = await send('POST', path + '/confirm', {
    version: order.version,
    shippingIdr: 0,
    finalAmountIdr: 250000,
    depositDueIdr: 125000,
  })
  expect(confirmed.status).toBe(200)
  const steps = ['preparing', 'ready', 'completed']
  for (const [index, status] of steps.entries()) {
    const update = await send('POST', path + '/transitions', { status, version: index + 2 })
    expect(update.status).toBe(200)
  }

  // Gunakan waktu selesai untuk ketiga pembukuan, termasuk saat hari WIB berganti.
  const detail = await (await get(path)).json<OrderDetail>()
  expect(detail).toMatchObject({ notes, status: 'completed' })
  const at = detail.completedAt!
  const period = wibDay(new Date(at * 1000)).date
  const month = period.slice(0, 7)
  const payment = await send('POST', path + '/payments', {
    type: 'settlement',
    version: detail.version,
    merchantReference,
    merchantVerified: true,
    amountIdr: 250000,
    paidAt: at,
  })
  expect(payment.status).toBe(201)
  const { id: paymentId } = await payment.json<{ id: string }>()
  const expense = await send('POST', '/api/expenses', {
    category: 'ingredients',
    note: expenseNote,
    amountIdr: 30000,
    spentAt: at,
  })
  expect(expense.status).toBe(201)
  const { id: expenseId } = await expense.json<{ id: string }>()

  const cashflow = await (await get('/api/reports/cashflow?month=' + month)).json()
  expect(cashflow).toMatchObject({ rows: [{ id: paymentId, merchantReference }] })
  const expenses = await (await get('/api/expenses?period=' + period)).json()
  expect(expenses).toMatchObject({ rows: [{ id: expenseId, note: expenseNote }] })

  const audit = await bindings.DB.prepare('SELECT * FROM audit_log ORDER BY rowid').all()
  const event = (action: string, entity: string, id: string) => ({
    id: expect.any(String),
    actor_id: ownerId,
    action,
    entity,
    entity_id: id,
    created_at: expect.any(Number),
  })
  expect(audit.results).toEqual([
    ...['confirmed', ...steps].map((status) => event('order.' + status, 'order', order.id)),
    event('payment.settlement', 'payment', paymentId),
    event('expense.record', 'expense', expenseId),
  ])

  const replay = await submit()
  expect(replay.status).toBe(200)
  expect(await replay.json()).toEqual(receipt)
  for (const internal of [key, order.id, paymentId, expenseId]) {
    expect(JSON.stringify(receipt)).not.toContain(internal)
  }

  const overview = await (await get('/api/reports/overview?period=' + period)).json()
  expect(overview).toMatchObject({
    totals: { receivedIdr: 250000, expensesIdr: 30000, netCashIdr: 220000 },
    rows: [{ reference: receipt.reference, payments: [{ id: paymentId }] }],
  })
  const sales = await (await get('/api/reports/sales?month=' + month)).json()
  expect(sales).toMatchObject({ rows: [{ reference: receipt.reference }] })
  for (const [name, value] of Object.entries({ receipt, overview, sales, audit: audit.results })) {
    const json = JSON.stringify(value)
    for (const privateValue of [notes, merchantReference, expenseNote]) {
      expect(json, name).not.toContain(privateValue)
    }
  }
})
