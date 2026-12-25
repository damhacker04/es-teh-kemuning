import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { OrderDetail } from '../../src/contracts/order-view'
import type { ReportOverview, ReportTotals } from '../../src/contracts/report-view'
import { admin, loginPage } from './admin'

const wib = (seconds: number) => new Date((seconds + 7 * 3600) * 1000).toISOString()
const rupiah = (n: number) => (n < 0 ? '−' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID')
const notes = 'Pisahkan es untuk meja panitia'
const expenseNote = 'Pembelian teh untuk panitia'

// Semua penulisan lewat UI. API hanya dibaca untuk mencocokkan dua tampilan dan CSV.
async function report(owner: Page, period: string): Promise<ReportOverview> {
  const response = await owner.request.get(admin + '/api/reports/overview', { params: { period } })
  expect(response.status()).toBe(200)
  return response.json()
}

async function orderFromCustomer(customer: Page) {
  await customer.goto('/')
  await customer
    .locator('#dots')
    .getByRole('button', { name: 'Es Teh Original', exact: true })
    .click()
  await customer.locator('#order').click()
  await expect(customer.locator('#variant')).toHaveValue('original-medium')
  await customer.locator('#qty').fill('50')
  await customer.locator('#add-drink').click()
  await customer.locator('input[name=purpose][value=acara]').check()
  await customer.locator('#date').fill('2099-10-18')
  await customer.locator('#notes').fill(notes)
  await customer.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(customer.locator('#review-total')).toHaveText('Rp250.000')
  await customer.locator('#save').click()
  await expect(customer.locator('#reference')).toHaveText(/^D17-[A-Z0-9]{6}$/)
  await expect(customer.locator('#saved-total')).toContainText('50 cup · Subtotal Rp250.000')
  return customer.locator('#reference').innerText()
}

async function confirm(owner: Page, reference: string) {
  await owner.locator('#reference').fill(reference)
  await owner.locator('#lookup').getByRole('button', { name: 'Cari', exact: true }).click()
  await expect(owner.locator('#orders > div')).toHaveCount(1)
  await owner.locator('#orders a').filter({ hasText: reference }).click()
  await expect(owner.locator('#order-detail')).toContainText(notes)
  const id = new URL(owner.url()).hash.split('/')[1]!
  await owner.locator('#open-confirm').click()
  await expect(owner.locator('#confirm-total')).toHaveText('Rp250.000')
  await expect(owner.locator('#confirm-dp-total')).toHaveText('Rp125.000')
  await owner.locator('#confirm-time').fill('10:00')
  await owner.locator('#confirm-agreed').check()
  await owner.locator('#confirm-save').click()
  await expect(owner.locator('#record-deposit')).toBeVisible()
  return id
}

async function payment(owner: Page, kind: 'deposit' | 'settlement', time: string) {
  const merchant = 'QR-' + randomUUID().slice(0, 13).toUpperCase()
  await owner.locator('#record-' + kind).click()
  await expect(owner.locator('#pay-amount')).toHaveValue('125000')
  await owner.locator('#pay-reference').fill(merchant)
  await owner.locator('#pay-time').fill(time)
  await owner.locator('#pay-verified').check()
  await owner.locator('#pay-save').click()
  const history = owner.locator('#payment-history')
  await expect(history).toContainText(merchant)
  await expect(owner.locator('#payment-summary .money-total dd')).toHaveText(
    kind === 'deposit' ? 'Rp125.000' : 'Rp0',
  )
  await history.getByRole('link', { name: /Lihat rincian pesanan/ }).click()
  await expect(owner.locator('#order-history')).toContainText(
    kind === 'deposit' ? 'DP diterima · Rp125.000' : 'Pelunasan · Rp125.000',
  )
  return merchant
}

async function advance(owner: Page, status: 'preparing' | 'ready' | 'completed') {
  await owner.locator('#action-' + status).click()
  await expect(owner.locator('#order-review')).toBeVisible()
  await owner.locator('#transition-submit').click()
  await expect(owner.locator('#order-detail')).toBeVisible()
}

async function expense(owner: Page, time: string) {
  await owner.goto(admin + '/laporan?period=' + time.slice(0, 10))
  await expect(owner.locator('#report-export')).toBeEnabled()
  await owner.locator('#report-add').click()
  await owner.locator('#expense-category').selectOption('ingredients')
  await owner.locator('#expense-amount').fill('37500')
  await owner.locator('#expense-time').fill(time)
  await owner.locator('#expense-note').fill(expenseNote)
  await owner.locator('#expense-save').click()
  await expect(owner.locator('#expense-success')).toBeVisible()
  await expect(owner.locator('#expense-list')).toContainText(expenseNote)
}

async function checkExport(owner: Page, period: string, t: ReportTotals, privateData: string[]) {
  await expect(owner.locator('#report-period')).toHaveValue(period)
  await expect(owner.locator('#report-sales')).toHaveText(rupiah(t.salesIdr))
  await expect(owner.locator('#report-received')).toHaveText(rupiah(t.receivedIdr))
  await expect(owner.locator('#report-spent')).toHaveText(rupiah(t.outflowsIdr))
  await expect(owner.locator('#report-net')).toHaveText(rupiah(t.netCashIdr))
  await expect(owner.locator('#report-profit')).toHaveText(rupiah(t.estimatedProfitIdr))
  const download = owner.waitForEvent('download')
  await owner.locator('#report-export').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('laporan-' + period + '.csv')
  const csv = await readFile(await file.path(), 'utf8')
  for (const value of privateData) expect(csv).not.toContain(value)
  expect(csv.trim().split(/\r?\n/).at(-1)).toBe(
    [
      'Total ' + period,
      t.completedOrders,
      t.cups,
      t.salesIdr,
      t.receipts,
      t.receivedIdr,
      t.refundsIdr,
      t.adjustmentsIdr,
      t.expenseCount,
      t.expensesIdr,
      t.outflowsIdr,
      t.netCashIdr,
      t.estimatedProfitIdr,
    ].join(';'),
  )
}

test('dua perangkat dari pemesanan acara sampai DP, penyerahan, biaya dan ekspor harian WIB', async ({
  page,
  browser,
  viewport,
  isMobile,
  hasTouch,
}) => {
  test.setTimeout(60000)
  const owner = await browser.newPage({ viewport, isMobile, hasTouch })
  try {
    const reference = await orderFromCustomer(page)
    await loginPage(owner, '/pesanan')
    // Tetapkan jam kas sekali. Catat juga saldo hari berikutnya bila proses melewati tengah malam.
    const { serverTime } = await (await owner.request.get(admin + '/api/session')).json()
    const time = wib(serverTime).slice(0, 16)
    const period = time.slice(0, 10)
    const before = await report(owner, period)
    const tomorrow = await report(owner, wib(serverTime + 86400).slice(0, 10))
    const id = await confirm(owner, reference)
    const dp = await payment(owner, 'deposit', time)
    const partial = await report(owner, period)
    expect(partial.balances.outstandingIdr).toBe(before.balances.outstandingIdr + 125000)
    expect(partial.totals.receivedIdr).toBe(before.totals.receivedIdr + 125000)
    expect(partial.totals.salesIdr).toBe(before.totals.salesIdr)
    await advance(owner, 'preparing')
    await advance(owner, 'ready')
    const final = await payment(owner, 'settlement', time)
    await advance(owner, 'completed')
    await expect(owner.locator('#order-history')).toContainText('Selesai')
    const order: OrderDetail = await (await owner.request.get(admin + '/api/orders/' + id)).json()
    expect(order).toMatchObject({
      reference,
      source: 'web',
      version: 7,
      status: 'completed',
      paymentStatus: 'paid',
      balanceIdr: 0,
      netPaidIdr: 250000,
      depositDueIdr: 125000,
      neededTime: '10:00',
    })
    expect(order.completedAt).toBeTruthy()
    const saleDay = wib(order.completedAt!).slice(0, 10)
    await expense(owner, time)
    const after = await report(owner, period)
    const b = before.totals
    const sale = saleDay === period ? 1 : 0
    expect(after.balances).toEqual(before.balances)
    expect(after.totals).toEqual({
      ...b,
      completedOrders: b.completedOrders + sale,
      salesIdr: b.salesIdr + sale * 250000,
      cups: b.cups + sale * 50,
      receipts: b.receipts + 2,
      receivedIdr: b.receivedIdr + 250000,
      expenseCount: b.expenseCount + 1,
      expensesIdr: b.expensesIdr + 37500,
      outflowsIdr: b.outflowsIdr + 37500,
      netCashIdr: b.netCashIdr + 212500,
      estimatedProfitIdr: b.estimatedProfitIdr + sale * 250000 - 37500,
    })
    await checkExport(owner, period, after.totals, [notes, expenseNote, dp, final, reference])
    if (saleDay !== period) {
      expect(saleDay).toBe(tomorrow.period)
      const next = await report(owner, saleDay)
      expect(next.totals.salesIdr).toBe(tomorrow.totals.salesIdr + 250000)
      expect(next.totals.netCashIdr).toBe(tomorrow.totals.netCashIdr)
      await owner.goto(admin + '/laporan?period=' + saleDay)
    }
    const row = owner.locator('#report-orders details').filter({ hasText: reference })
    await expect(row.locator('summary')).toContainText('50 cup')
    await expect(row.locator('summary')).toContainText('Rp250.000')
    await expect(page.locator('#reference')).toHaveText(reference)
    await expect(page.locator('#success')).not.toContainText(notes)
  } finally {
    await owner.context().close()
  }
})
