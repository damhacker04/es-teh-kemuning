import { expect, it } from 'vitest'
import type { ReportOverview } from '../../src/contracts/report-view'
import type { Header, OrderDetail } from '../../src/modules/orders/application/manage'
import type { ReportReader } from '../../src/modules/reports/application/ports'
import { adminClient, publicOrigin } from './admin-client'

type Dashboard = { date: string; cashIdr: number; completedToday: number }
type Cashflow = Awaited<ReturnType<ReportReader['cashflow']>>

// Acuan kalender terpisah dari implementasi aplikasi dan zona waktu komputer.
const wibDate = (seconds: number) =>
  new Date((seconds + 7 * 3600) * 1000).toISOString().slice(0, 10)

async function body<T>(response: Response, status: number) {
  expect(response.status).toBe(status)
  return response.json<T>()
}

it('merekonsiliasi pesanan web selesai dan pesanan manual batal dari antrean sampai laporan WIB', async () => {
  const { publicFetch, get, send } = await adminClient()
  const read = async <T>(path: string) => body<T>(await get(path), 200)
  const change = async (path: string, payload: object) =>
    body<Header>(await send('POST', path, payload), 200)
  const create = async (path: string, payload: object) =>
    body<{ id: string }>(await send('POST', path, payload), 201)
  const overview = (period: string) =>
    read<ReportOverview>('/api/reports/overview?period=' + period)
  const cashflow = (month: string) => read<Cashflow>('/api/reports/cashflow?month=' + month)
  const balances = '/api/reports/balances'

  // Pelanggan dan pemilik memesan dari revisi terbit yang sama melalui API masing-masing.
  const { catalogVersion, policyVersion } = await body<{
    catalogVersion: number
    policyVersion: number
  }>(await publicFetch('/api/storefront'), 200)
  const common = { catalogVersion, policyVersion, neededOn: '2099-04-07', notes: '' }
  expect(await read('/api/orders/catalog')).toMatchObject({ catalogVersion, policyVersion })
  const receipt = await body<{ reference: string }>(
    await publicFetch('/api/orders?summary=1', {
      method: 'POST',
      headers: {
        Origin: publicOrigin,
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({
        ...common,
        purpose: 'acara',
        delivery: 'antar',
        items: [{ variantId: 'original-medium', qty: 50 }],
        turnstileToken: 'uji',
      }),
    }),
    201,
  )
  expect(receipt).toMatchObject({ summary: { totalCups: 50, subtotalIdr: 250000 } })
  const manual = await create('/api/orders', {
    ...common,
    manualChannel: 'stand',
    purpose: 'biasa',
    delivery: 'ambil',
    items: [{ variantId: 'original-medium', qty: 2 }],
  })
  const queue = await read<{ orders: Header[] }>('/api/orders?reference=' + receipt.reference)
  expect(queue.orders).toMatchObject([
    { reference: receipt.reference, source: 'web', estimatedIdr: 250000 },
  ])
  const web = queue.orders[0]!
  const webPath = '/api/orders/' + web.id
  const standPath = '/api/orders/' + manual.id
  expect(await read(standPath)).toMatchObject({ source: 'admin', manualChannel: 'stand' })
  expect(await read('/api/dashboard')).toMatchObject({ pending: 2 })
  const agreed = await change(webPath + '/confirm', {
    version: web.version,
    shippingIdr: 10000,
    depositDueIdr: 125000,
    depositBasis: 'withoutShipping',
  })
  expect(agreed).toMatchObject({ finalAmountIdr: 260000, depositDueIdr: 125000 })
  const stand = await change(standPath + '/confirm', { version: 1, shippingIdr: 0 })
  expect(stand).toMatchObject({ finalAmountIdr: 10000 })
  expect(await read(balances)).toMatchObject({ openOrders: 2, outstandingIdr: 270000 })
  expect(await read('/api/dashboard')).toMatchObject({ pending: 0, depositPending: 1 })

  // Kedua penerimaan pertama jatuh satu detik sebelum awal bulan WIB.
  const currentMonth = wibDate(Math.floor(Date.now() / 1000)).slice(0, 7)
  const prior = Date.parse(currentMonth + '-01T00:00:00+07:00') / 1000 - 1
  const previousMonth = wibDate(prior).slice(0, 7)
  await create(webPath + '/payments', {
    version: agreed.version,
    type: 'deposit',
    merchantVerified: true,
    merchantReference: 'UJI-DP',
    amountIdr: 125000,
    paidAt: prior,
  })
  const payment = await create(standPath + '/payments', {
    version: stand.version,
    type: 'settlement',
    merchantVerified: true,
    merchantReference: 'UJI-STAND',
    amountIdr: 10000,
    paidAt: prior,
  })
  await change(standPath + '/transitions', {
    version: 3,
    status: 'cancelled',
    reason: 'Batal di stand',
  })
  const open = { openOrders: 1, outstandingIdr: 135000, cancelledOrders: 1, cancelledIdr: 10000 }
  expect(await read(balances)).toMatchObject(open)
  expect((await overview(previousMonth)).balances).toMatchObject(open)
  expect(await read('/api/dashboard')).toMatchObject({
    depositPending: 0,
    orders: [{ id: web.id }],
  })
  for (const [index, status] of ['preparing', 'ready', 'completed'].entries()) {
    await change(webPath + '/transitions', { version: 3 + index, status })
  }
  const detail = await read<OrderDetail>(webPath)
  expect(detail).toMatchObject({ status: 'completed', balanceIdr: 135000 })
  const at = detail.completedAt!
  const day = wibDate(at)
  const month = day.slice(0, 7)
  const checked = { paidAt: at, merchantVerified: true }
  const paid = await create(webPath + '/payments', {
    ...checked,
    version: detail.version,
    type: 'settlement',
    amountIdr: 135000,
    merchantReference: 'UJI-WEB',
  })
  const refund = await create(standPath + '/payments', {
    ...checked,
    version: 4,
    type: 'refund',
    amountIdr: -9000,
    relatedPaymentId: payment.id,
    reason: 'Pengembalian stand',
  })
  expect(await read(balances)).toMatchObject({
    openOrders: 0,
    cancelledIdr: 1000,
    rows: [{ orderId: manual.id, kind: 'cancelled', netPaidIdr: 1000 }],
  })
  const correction = await create(standPath + '/payments', {
    ...checked,
    version: 5,
    type: 'adjustment',
    amountIdr: -1000,
    relatedPaymentId: refund.id,
    reason: 'Pengembalian sebenarnya penuh',
  })
  expect(await read(standPath + '/payments')).toMatchObject({
    status: 'cancelled',
    netPaidIdr: 0,
    balanceIdr: null,
  })
  expect(await read(webPath + '/payments')).toMatchObject({
    status: 'completed',
    netPaidIdr: 260000,
    balanceIdr: 0,
  })

  const expense = { spentAt: at, category: 'packaging', note: 'Gelas' }
  await create('/api/expenses', { ...expense, amountIdr: 23000 })
  const wrong = await create('/api/expenses', { ...expense, amountIdr: 4000 })
  expect((await overview(day)).totals).toMatchObject({
    expenseCount: 2,
    expensesIdr: 27000,
    netCashIdr: 98000,
  })
  await create('/api/expenses/' + wrong.id + '/void', { reason: 'Biaya sudah termasuk' })

  // Kas QRIS terpisah dari biaya. Omzet hanya berasal dari satu pesanan selesai beserta ongkir.
  const old = await cashflow(previousMonth)
  expect(old).toMatchObject({ total: 2, receivedIdr: 135000, netCashIdr: 135000 })
  const previous = await overview(previousMonth)
  expect(previous.totals).toMatchObject({ salesIdr: 0, receipts: 2, netCashIdr: old.netCashIdr })
  expect(await read('/api/reports/sales?month=' + previousMonth)).toMatchObject({
    total: 0,
    completedOrders: 0,
    salesIdr: 0,
    rows: [],
  })
  expect(previous.trend.at(-1)).toMatchObject({ key: wibDate(prior), receivedIdr: 135000 })
  const cash = await cashflow(month)
  expect(cash).toMatchObject({
    total: 3,
    receivedIdr: 135000,
    refundsIdr: -9000,
    adjustmentsIdr: -1000,
    netCashIdr: 125000,
  })
  expect(cash.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: paid.id, orderId: web.id }),
      expect.objectContaining({ id: refund.id, orderId: manual.id, relatedPaymentId: payment.id }),
      expect.objectContaining({
        id: correction.id,
        orderId: manual.id,
        relatedPaymentId: refund.id,
      }),
    ]),
  )
  expect(await read('/api/reports/sales?month=' + month)).toMatchObject({
    total: 1,
    completedOrders: 1,
    salesIdr: 260000,
    rows: [{ orderId: web.id, shippingIdr: 10000 }],
  })
  const report = await overview(month)
  expect(report.totals).toEqual({
    completedOrders: 1,
    cups: 50,
    salesIdr: 260000,
    receipts: 1,
    receivedIdr: cash.receivedIdr,
    refundsIdr: cash.refundsIdr,
    adjustmentsIdr: cash.adjustmentsIdr,
    expenseCount: 1,
    expensesIdr: 23000,
    outflowsIdr: 32000,
    netCashIdr: 102000,
    estimatedProfitIdr: 237000,
  })
  expect(report.categories).toEqual([{ category: 'packaging', amountIdr: 23000, count: 1 }])
  expect(report.rows).toMatchObject([
    { orderId: web.id, reference: receipt.reference, paymentCount: 2, balanceIdr: 0 },
  ])
  expect(report.balances).toEqual({
    openOrders: 0,
    outstandingIdr: 0,
    overpaidOrders: 0,
    overpaidIdr: 0,
    cancelledOrders: 0,
    cancelledIdr: 0,
  })
  expect(await read(balances)).toMatchObject({ ...report.balances, total: 0, rows: [] })
  expect((await overview(previousMonth)).balances).toEqual(report.balances)
  expect((await overview(day)).totals).toEqual(report.totals)
  expect(report.trend.find((slot) => slot.key === day)).toEqual({ key: day, ...report.totals })
  // Bandingkan bulan pada grafik tahunan, termasuk ketika DP jatuh pada tahun lalu.
  for (const summary of [previous, report]) {
    const year = await overview(summary.period.slice(0, 4))
    expect(year.trend.find((slot) => slot.key === summary.period)).toEqual({
      key: summary.period,
      ...summary.totals,
    })
  }
  // Dasbor selalu mengikuti tanggal server, sekalipun tes melintasi tengah malam WIB.
  const before = wibDate(Math.floor(Date.now() / 1000))
  const dashboard = await read<Dashboard>('/api/dashboard')
  expect([before, wibDate(Math.floor(Date.now() / 1000))]).toContain(dashboard.date)
  const today = await overview(dashboard.date)
  expect(dashboard).toMatchObject({
    orders: [],
    cashIdr: today.totals.netCashIdr,
    completedToday: today.totals.completedOrders,
  })
})
