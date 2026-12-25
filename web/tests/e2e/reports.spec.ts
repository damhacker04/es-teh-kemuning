import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import type { ReportOverview, ReportSale } from '../../src/contracts/report-view'
import { summarize } from '../../src/modules/reports/domain/totals'
import { admin, loginApi } from './admin'

const api = admin + '/api/reports/overview'
const reports = admin + '/laporan'
const epoch = (date: string) => Date.parse(date + 'T09:30:00+07:00') / 1000

function example(): ReportOverview {
  const period = '2025-01'
  const { trend, totals } = summarize(period, [
    { key: '2025-01-02', receipts: 1, receivedIdr: 125000, refundsIdr: 0, adjustmentsIdr: 0 },
    { key: '2025-01-03', completedOrders: 1, salesIdr: 250000, cups: 50 },
    { key: '2025-01-01', expenseCount: 1, expensesIdr: 45000 },
  ])
  const row: ReportSale = {
    orderId: 'sample',
    reference: 'D17-K7M4P9',
    completedAt: epoch('2025-01-03'),
    finalAmountIdr: 250000,
    shippingIdr: 0,
    cups: 50,
    netPaidIdr: 250000,
    balanceIdr: 0,
    paymentCount: 2,
    payments: [
      { id: 'final', type: 'settlement', paidAt: epoch('2025-01-02'), amountIdr: 125000 },
      { id: 'dp', type: 'deposit', paidAt: epoch('2024-12-30'), amountIdr: 125000 },
    ],
  }
  return {
    period,
    totals,
    trend,
    categories: [{ category: 'ingredients', count: 1, amountIdr: 45000 }],
    balances: {
      openOrders: 0,
      outstandingIdr: 0,
      overpaidOrders: 0,
      overpaidIdr: 0,
      cancelledOrders: 0,
      cancelledIdr: 0,
    },
    rows: [row],
    page: 1,
    limit: 5,
    total: 1,
  }
}

test.beforeEach(async ({ page }) => {
  await loginApi(page.request)
})

test('dana pesanan batal dan kelebihan bayar tetap terlihat ketika tidak ada tagihan aktif', async ({
  page,
}) => {
  const data = example()
  data.balances = {
    ...data.balances,
    overpaidOrders: 1,
    overpaidIdr: 5000,
    cancelledOrders: 1,
    cancelledIdr: 125000,
  }
  await page.route(api + '?*', (r) => r.fulfill({ json: data }))
  await page.goto(reports + '?period=2025-01')
  await expect(page.locator('#report-open')).toContainText('2 perlu diperiksa')
  await expect(page.locator('#report-review')).toContainText('Rp125.000')
  await expect(page.locator('#report-exceptions')).toContainText('Rp5.000')
  await expect(page.locator('#report-balances')).toHaveAttribute('href', '/pembayaran')
})

test('grafik membedakan omzet dari DP lintas bulan, kas dan laba serta menautkan transaksi', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(api + '?*', (r) => r.fulfill({ json: example() }))
  await page.route(admin + '/api/expenses?*', (r) =>
    r.fulfill({
      json: {
        page: 1,
        period: '2025-01',
        limit: 10,
        total: 1,
        rows: [
          {
            id: 'cost',
            category: 'ingredients',
            spentAt: epoch('2025-01-01'),
            note: 'Teh dan gula pasir',
            amountIdr: 45000,
            voidedAt: null,
            voidReason: null,
          },
        ],
      },
    }),
  )
  await page.goto(reports + '?period=2025-01')
  await expect(page.locator('#report-sales')).toHaveText('Rp250.000')
  await expect(page.locator('#report-cups')).toHaveText('1 pesanan · 50 cup')
  await expect(page.locator('#report-received')).toHaveText('Rp125.000')
  await expect(page.locator('#report-net')).toHaveText('Rp80.000')
  await expect(page.locator('#report-profit')).toHaveText('Rp205.000')
  await expect(page.locator('#report-orders')).toContainText('DP · 30 Des 2024')
  await expect(page.locator('#report-orders .button')).toHaveAttribute(
    'href',
    '/pembayaran#detail/sample',
  )
  await expect(page.locator('#report-orders a').last()).toHaveAttribute(
    'href',
    '/pesanan#detail/sample',
  )
  await expect(page.locator('#report-payments')).toHaveAttribute(
    'href',
    '/pembayaran?month=2025-01',
  )
  await expect(page.locator('.trend-point').first()).toContainText('Rp45.000')
  await expect(page.locator('#expense-list')).toContainText('Teh dan gula pasir')
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.screenshot({ path: info.outputPath('laporan.png') })
  await page.locator('#trend-metric').selectOption('profit')
  await expect(page.locator('.trend-point').first()).toContainText('−Rp45.000')
  await page.locator('#trend-next').click()
  await expect(page.locator('.trend-point').first()).toContainText('4 Jan')
  await page.locator('#trend-prev').click()
  await expect(page.locator('.trend-point').first()).toContainText('1 Jan')
  await page.locator('#report-orders summary').click()
  await expect(page.locator('#report-orders .sale-body')).toBeHidden()
  for (const width of [320, 360, 390, 430, 600, 768, 920, 921, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 880 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      String(width),
    ).toBeLessThanOrEqual(1)
  }
  expect(errors).toEqual([])
})

test('ekspor CSV nyata mengikuti filter periode WIB dan menjaga kerahasiaan catatan', async ({
  page,
}, info) => {
  const year = info.project.name === 'hp' ? '2007' : '2006'
  const month = year + '-02'
  const day = month + '-22'
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  const result = await page.request.post(admin + '/api/expenses', {
    headers: { Origin: admin, 'X-CSRF-Token': csrfToken, 'Idempotency-Key': randomUUID() },
    data: {
      category: 'transport',
      amountIdr: 21500,
      note: '=CATATAN_PRIBADI',
      spentAt: epoch(day),
    },
  })
  expect(result.status()).toBe(201)
  await page.goto(reports + '?period=' + day)
  const input = page.locator('#report-period')
  await expect(page.locator('#report-net')).toHaveText('−Rp21.500')
  await expect(page.locator('#report-trend')).toContainText('09.00')
  await page.locator('button[data-length="4"]').click()
  await expect(input).toHaveValue(year)
  await expect(page.locator('#trend-title')).toHaveText('Rincian bulanan')
  await expect(page.locator('#report-trend')).toContainText('Feb')
  await expect(page.locator('#report-spent')).toHaveText('Rp21.500')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#report-export').click(),
  ])
  expect(file.suggestedFilename()).toBe('laporan-' + year + '.csv')
  const csv = await readFile(await file.path(), 'utf8')
  expect(csv).not.toContain('CATATAN_PRIBADI')
  const lines = csv.trim().split('\r\n')
  expect(lines).toHaveLength(14)
  expect(lines[2]).toBe(month + ';0;0;0;0;0;0;0;1;21500;21500;-21500;-21500')
  expect(lines.at(-1)).toBe('Total ' + year + lines[2]!.slice(7))
  await page.locator('button[data-length="7"]').click()
  await input.fill(month)
  await expect(page.locator('#report-spent')).toHaveText('Rp21.500')
  await expect(page.locator('#trend-title')).toHaveText('Rincian harian')
  await page.locator('#report-payments').click()
  await expect(page.locator('#cash-period')).toHaveValue(month)
  await expect(page.locator('#cash-totals')).toContainText('Februari ' + year)
})

test('laporan gagal tidak menampilkan angka lama dan dapat dimuat ulang tanpa menghalangi pengeluaran', async ({
  page,
}) => {
  await page.goto(reports + '?period=2009-01')
  await expect(page.locator('#report-sales')).toHaveText('Rp0')
  await page.route(
    api + '?*',
    (r) => r.fulfill({ status: 503, json: { error: 'Laporan belum tersedia.' } }),
    { times: 1 },
  )
  await page.locator('#report-prev').click()
  await expect(page.locator('#report-message')).toContainText('Laporan belum tersedia.')
  await expect(page.locator('#results')).toBeHidden()
  await expect(page.locator('#report-export')).toBeDisabled()
  await expect(page.locator('#expense-open')).toBeEnabled()
  await page.locator('#report-retry').click()
  await expect(page.locator('#report-period')).toHaveValue('2008-12')
  await expect(page.locator('#results')).toBeVisible()
  await expect(page.locator('#report-trend')).toContainText('Belum ada')
  await page.locator('#report-current').click()
  await expect(page.locator('#report-next')).toBeDisabled()
})

test('rincian berganti halaman tanpa mengubah nilai total periode', async ({ page }) => {
  await page.route(api + '?*', (r) => {
    const data = example()
    const index = Number(new URL(r.request().url()).searchParams.get('page'))
    const rows = Array.from({ length: 6 }, (_, i) => ({
      ...data.rows[0]!,
      orderId: 'order-' + i,
      reference: 'D17-T0000' + i,
    }))
    const summary = summarize(data.period, [
      { key: '2025-01-03', completedOrders: 6, cups: 300, salesIdr: 1500000 },
    ])
    return r.fulfill({
      json: {
        ...data,
        ...summary,
        total: 6,
        page: index,
        rows: rows.slice((index - 1) * 5, index * 5),
      },
    })
  })
  await page.goto(reports + '?period=2025-01')
  await expect(page.locator('#report-orders details')).toHaveCount(5)
  await page.locator('#sales-next').click()
  await expect(page.locator('#report-orders details')).toHaveCount(1)
  await expect(page.locator('#report-orders')).toContainText('D17-T00005')
  await expect(page.locator('#report-sales')).toHaveText('Rp1.500.000')
  await page.locator('#sales-prev').click()
  await expect(page.locator('#report-orders details')).toHaveCount(5)
})
