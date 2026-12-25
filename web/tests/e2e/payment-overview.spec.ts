import { expect, test, type Page } from '@playwright/test'
import type { BalancePage, CashPage } from '../../src/contracts/payment-view'
import { admin, loginApi } from './admin'

const home = admin + '/pembayaran'
const reports = admin + '/api/reports/'

// Sebelas pesanan memberi dua halaman, dengan satu kelebihan bayar dan satu pembatalan.
const balances: BalancePage['rows'] = Array.from({ length: 11 }, (_, i) => ({
  orderId: 'order-' + i,
  reference: 'D17-K7M4' + (10 + i),
  neededOn: '2027-01-03',
  kind: i === 1 ? 'overpaid' : i === 2 ? 'cancelled' : 'due',
  status: i === 2 ? 'cancelled' : 'confirmed',
  finalAmountIdr: 250000,
  netPaidIdr: i === 1 ? 255000 : 125000,
  balanceIdr: i === 1 ? -5000 : i === 2 ? null : 125000,
}))
function slice<T>(items: T[], query: URLSearchParams) {
  const page = Number(query.get('page')),
    limit = Number(query.get('limit'))
  return { page, limit, total: items.length, rows: items.slice((page - 1) * limit, page * limit) }
}

async function fixtures(page: Page) {
  await loginApi(page.request)
  await page.route(reports + 'cashflow?*', (route) => {
    const query = new URL(route.request().url()).searchParams
    const monthWib = query.get('month')!
    const entries: CashPage['rows'] =
      monthWib === '2001-12'
        ? []
        : balances.map((order, i) => ({
            orderId: order.orderId,
            reference: order.reference,
            id: 'transaction-' + i,
            type: order.kind === 'overpaid' ? 'settlement' : 'deposit',
            amountIdr: order.netPaidIdr,
            merchantReference: 'QR-0101-' + (3010 + i),
            reason: null,
            relatedPaymentId: null,
            paidAt: Date.parse(monthWib + '-01T00:10:00+07:00') / 1000 - i,
          }))
    const receivedIdr = entries.reduce((total, row) => total + row.amountIdr, 0)
    return route.fulfill({
      json: {
        ...slice(entries, query),
        monthWib,
        receivedIdr,
        refundsIdr: 0,
        adjustmentsIdr: 0,
        netCashIdr: receivedIdr,
      } satisfies CashPage,
    })
  })
  await page.route(reports + 'balances?*', (route) => {
    const query = new URL(route.request().url()).searchParams
    const kind = query.get('kind')
    const rows = balances.filter((row) => !kind || kind === row.kind)
    return route.fulfill({
      json: {
        ...slice(rows, query),
        openOrders: 9,
        outstandingIdr: 1125000,
        overpaidOrders: 1,
        overpaidIdr: 5000,
        cancelledOrders: 1,
        cancelledIdr: 125000,
      } satisfies BalancePage,
    })
  })
}

test('bulan QRIS dan halaman kas berubah tanpa mengubah saldo lintas periode', async ({
  page,
}, info) => {
  await fixtures(page)
  await page.goto(home)
  await expect(page.locator('#cash-totals')).toContainText('Rp1.505.000')
  await expect(page.locator('#balance-summary')).toContainText('Rp1.125.000')
  await expect(page.locator('#cash-prev')).toBeDisabled()
  await expect(page.locator('#balance-prev')).toBeDisabled()
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  await page.screenshot({ path: info.outputPath('ikhtisar-pembayaran.png'), fullPage: true })
  await page.locator('#cash-next').click()
  await expect(page.locator('#cash-next')).toBeDisabled()
  await expect(page.locator('#cash-entries a')).toHaveCount(1)
  await expect(page.locator('#cash-entries')).toContainText('D17-K7M420')
  await expect(page.locator('#cash-totals')).toContainText('Rp1.505.000')
  await expect(page.locator('#balance-entries a')).toHaveCount(10)
  const period = page.locator('#cash-period')
  const current = await period.inputValue()
  await period.fill('2001-12')
  await expect(page.locator('#cash-totals')).toContainText('Desember 2001')
  await expect(page.locator('#cash-entries')).toContainText('Belum ada transaksi')
  await expect(page.locator('#cash-next')).toBeHidden()
  await page.locator('#cash-now').click()
  await expect(period).toHaveValue(current)
  await expect(page.locator('#cash-entries a')).toHaveCount(10)
  await expect(page.locator('#cash-prev')).toBeDisabled()
  // Transaksi terakhir tidak lagi tersedia saat pengelola beralih halaman.
  await page.route(
    reports + 'cashflow?*',
    (route) =>
      route.fulfill({
        json: {
          monthWib: current,
          page: 2,
          limit: 10,
          total: 10,
          rows: [],
          receivedIdr: 1380000,
          refundsIdr: 0,
          adjustmentsIdr: 0,
          netCashIdr: 1380000,
        } satisfies CashPage,
      }),
    { times: 1 },
  )
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().startsWith(reports + 'cashflow?') &&
        new URL(r.url()).searchParams.get('page') === '1',
    ),
    page.locator('#cash-next').click(),
  ])
  await expect(page.locator('#cash-prev')).toBeDisabled()
  await expect(page.locator('#cash-entries a')).toHaveCount(10)
})

test('filter tagihan membedakan dana batal, kelebihan, dan belum lunas tanpa mengubah total', async ({
  page,
}) => {
  await fixtures(page)
  await page.goto(home)
  await page.locator('#balance-next').click()
  await expect(page.locator('#balance-next')).toBeDisabled()
  await expect(page.locator('#balance-entries')).toContainText('D17-K7M420')
  const rows = page.locator('#balance-entries a')
  const kind = page.locator('#balance-kind')
  await kind.selectOption('cancelled')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Dana pesanan batal')
  await expect(rows).toContainText('Rp125.000')
  await expect(rows).toHaveAttribute('href', '/pembayaran#detail/order-2')
  await kind.selectOption('overpaid')
  await expect(rows).toContainText('Kelebihan bayar')
  await expect(rows).toContainText('Rp5.000')
  await kind.selectOption('due')
  await expect(rows).toHaveCount(9)
  await expect(page.locator('#balance-summary')).toContainText('Rp1.125.000')
  await expect(page.locator('#balance-next')).toBeHidden()
  await expect(page.locator('#cash-entries a')).toHaveCount(10)
})

test('saldo diperbarui saat filter fokus tanpa mengganti halaman atau bulan yang sedang diketik', async ({
  page,
}) => {
  await page.clock.install()
  await fixtures(page)
  await page.goto(home)
  await page.locator('#balance-next').click()
  const kind = page.locator('#balance-kind')
  const entries = page.locator('#balance-entries')
  const period = page.locator('#cash-period')
  await expect(kind).toBeFocused()
  await expect(entries).toContainText('D17-K7M420')
  await expect(page.locator('#cash-totals')).toContainText('Rp1.505.000')
  const current = await period.inputValue()

  async function refresh() {
    const [cash, due] = await Promise.all([
      page.waitForResponse((r) => r.url().startsWith(reports + 'cashflow?')),
      page.waitForResponse((r) => r.url().startsWith(reports + 'balances?')),
      page.clock.fastForward(61000),
    ])
    expect(new URL(cash.url()).searchParams.get('month')).toBe(current)
    expect(new URL(due.url()).searchParams.get('page')).toBe('2')
    await expect(entries).toContainText('D17-K7M420')
  }
  await refresh()
  await expect(kind).toBeFocused()
  await period.focus()
  // Nilai parsial belum memicu change, sehingga bulan yang diterapkan tetap sama.
  await period.evaluate((input: HTMLInputElement) => {
    input.value = ''
  })
  await refresh()
  await expect(period).toBeFocused()
  await expect(period).toHaveValue('')
})

test('gangguan kas dapat dicoba ulang sementara tagihan kosong tetap terbaca', async ({ page }) => {
  await fixtures(page)
  await page.route(
    reports + 'cashflow?*',
    (route) => route.fulfill({ status: 503, json: { error: 'Kas belum tersedia.' } }),
    { times: 1 },
  )
  await page.route(reports + 'balances?*', (route) =>
    route.fulfill({
      json: {
        page: 1,
        limit: 10,
        total: 0,
        rows: [],
        openOrders: 0,
        outstandingIdr: 0,
        overpaidOrders: 0,
        overpaidIdr: 0,
        cancelledOrders: 0,
        cancelledIdr: 0,
      } satisfies BalancePage,
    }),
  )
  await page.goto(home)
  await expect(page.locator('#cash-entries')).toContainText('Kas belum tersedia.')
  await expect(page.locator('#cash-totals')).toBeHidden()
  await expect(page.locator('#balance-entries')).toContainText('Tidak ada pesanan')
  await page.locator('#cash-entries-retry').click()
  await expect(page.locator('#cash-entries a')).toHaveCount(10)
  await expect(page.locator('#cash-totals')).toBeVisible()
  await expect(page.locator('#balance-entries')).toContainText('Tidak ada pesanan')
})
