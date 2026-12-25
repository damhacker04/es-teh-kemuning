import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import type { Header, OrderDetail } from '../../src/contracts/order-view'
import { admin, loginApi } from './admin'

const orders = admin + '/api/orders'
const list = admin + '/pesanan'
const detail = (id: string) => list + '#detail/' + id
const neededOn = '2099-08-14'

test.beforeEach(async ({ page }) => {
  await loginApi(page.request)
})

// Navigasi melalui hash dapat memunculkan dialog sesudah click() selesai.
// Tunggu jawaban dialog ini sebelum menyiapkan jawaban untuk klik berikutnya.
async function leaveDraft(page: Page, selector: string, accept: boolean) {
  await Promise.all([
    page.waitForEvent('dialog').then((dialog) => (accept ? dialog.accept() : dialog.dismiss())),
    page.locator(selector).click(),
  ])
}

async function fitsScreen(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}

async function read(page: Page, id: string): Promise<OrderDetail> {
  const response = await page.request.get(orders + '/' + id)
  expect(response.status()).toBe(200)
  return response.json()
}

async function fromCustomer(page: Page, withPending = false): Promise<Header> {
  const menu = await page.request.get('/api/storefront')
  const { catalogVersion, policyVersion } = await menu.json()
  const items = [{ variantId: 'original-medium', qty: 50 }]
  if (withPending) items.push({ variantId: 'leci-pending', qty: 2 })
  const saved = await page.request.post('/api/orders', {
    headers: { Origin: new URL(menu.url()).origin, 'Idempotency-Key': randomUUID() },
    data: {
      catalogVersion,
      policyVersion,
      items,
      purpose: 'acara',
      delivery: withPending ? 'antar' : 'ambil',
      neededOn,
      notes: 'Es <em>dipisah</em>',
      turnstileToken: '',
    },
  })
  expect(saved.status()).toBe(201)
  const { reference } = await saved.json()
  const lookup = await page.request.get(orders, { params: { reference } })
  const result = await lookup.json()
  expect(result.orders).toMatchObject([{ reference, source: 'web', status: 'requested' }])
  return result.orders[0]
}

async function withPayment(page: Page, paid: 'deposit' | 'full') {
  const order = await fromCustomer(page)
  const base = orders + '/' + order.id
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  const headers = { Origin: admin, 'X-CSRF-Token': csrfToken }
  const confirmation = await page.request.post(base + '/confirm', {
    headers,
    data: { version: 1, shippingIdr: 0, depositDueIdr: 125000 },
  })
  expect(confirmation.status()).toBe(200)
  const payments = paid === 'full' ? ['deposit', 'settlement'] : ['deposit']
  for (const [index, type] of payments.entries()) {
    const result = await page.request.post(base + '/payments', {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {
        version: 2 + index,
        type,
        paidAt: Math.floor(Date.now() / 1000) - 1,
        amountIdr: 125000,
        merchantVerified: true,
        merchantReference: randomUUID(),
      },
    })
    expect(result.status()).toBe(201)
  }
  return order
}

async function reviewClosure(
  page: Page,
  status: 'rejected' | 'expired' | 'cancelled',
  reason: string,
) {
  await page.locator('#action-' + status).click()
  await expect(page.locator('#transition-submit')).toBeDisabled()
  await page.locator('#transition-reason').fill(reason)
  await expect(page.locator('#transition-submit')).toBeEnabled()
}

test('pesanan stand yang kehilangan respons disimpan sekali lalu dikonfirmasi tanpa ongkir', async ({
  page,
}, info) => {
  await page.goto(list)
  await page.locator('#order-manual-link').click()
  await page.locator('#manual-source').selectOption('stand')
  await page.locator('#manual-variant').selectOption('original-medium')
  await page.locator('#manual-qty').fill('2')
  await page.locator('#manual-add').click()
  await page.locator('#manual-variant-2').selectOption('hijau-medium')
  await page.locator('#manual-date').fill(neededOn)
  await page.locator('#manual-time').fill('10:00')
  await page.locator('#manual-notes').fill('Tanpa es')
  await expect(page.locator('#manual-total')).toContainText('15.000')
  await fitsScreen(page)
  await page.screenshot({ path: info.outputPath('pesanan-manual.png'), fullPage: true })

  let key = ''
  let body: string | null = null
  let saved!: Header
  await page.route(orders, async (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    if (!key) {
      key = request.headers()['idempotency-key']!
      body = request.postData()
      const response = await route.fetch()
      expect(response.status()).toBe(201)
      saved = await response.json()
      return route.abort('failed')
    }
    expect(request.headers()['idempotency-key']).toBe(key)
    expect(request.postData()).toBe(body)
    await route.continue()
  })
  await page.locator('#manual-save').click()
  await expect(page.locator('#manual-error')).toBeVisible()
  await expect(page.locator('#manual-qty')).toBeDisabled()
  await expect(page.locator('#manual-save')).toBeHidden()
  expect(key).toBeTruthy()
  const replay = page.waitForResponse((r) => r.url() === orders && r.request().method() === 'POST')
  await page.locator('#manual-retry').click()
  expect((await replay).status()).toBe(200)
  await expect(page).toHaveURL(detail(saved.id))
  await expect(page.locator('#order-detail')).toContainText(saved.reference)
  await expect(page.locator('#order-detail')).toContainText('Tanpa es')
  expect(await read(page, saved.id)).toMatchObject({
    source: 'admin',
    manualChannel: 'stand',
    neededTime: '10:00',
    requestedNeededTime: '10:00',
    version: 1,
    items: [
      { variantId: 'hijau-medium', qty: 1 },
      { variantId: 'original-medium', qty: 2 },
    ],
  })

  await page.locator('#open-confirm').click()
  await expect(page.locator('#confirm-time')).toHaveValue('10:00')
  await expect(page.locator('#confirm-total')).toContainText('15.000')
  await page.locator('#confirm-save').click()
  await expect(page.locator('#confirm-error')).toContainText('persetujuan pelanggan')
  await page.locator('#confirm-agreed').check()
  await page.locator('#confirm-save').click()
  await expect(page.locator('#action-preparing')).toBeVisible()
  expect(await read(page, saved.id)).toMatchObject({
    status: 'confirmed',
    version: 2,
    shippingIdr: 0,
    finalAmountIdr: 15000,
    neededTime: '10:00',
  })
})

test('cari pesanan web lalu sepakati varian tertunda, jadwal, ongkir, potongan dan dasar DP', async ({
  page,
}, info) => {
  const { reference, id } = await fromCustomer(page, true)
  await page.goto(list)
  await expect(page.locator('#reference')).toBeEnabled()
  await page.keyboard.press('Tab')
  await expect(page.locator('a.skip')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#order-list h1')).toBeFocused()
  await page.locator('#reference').fill(reference.toLowerCase())
  await page.locator('#filter-status').selectOption('requested')
  await page.locator('#filter-from').fill(neededOn)
  await page.locator('#filter-to').fill(neededOn)
  const filtered = page.waitForResponse((response) => {
    if (!response.url().startsWith(orders + '?')) return false
    const query = new URL(response.url()).searchParams
    return (
      query.get('reference')?.toUpperCase() === reference &&
      query.get('status') === 'requested' &&
      query.get('from') === neededOn &&
      query.get('to') === neededOn
    )
  })
  await page.locator('#lookup').getByRole('button', { name: 'Cari', exact: true }).click()
  expect((await filtered).status()).toBe(200)
  await expect(page.locator('#orders > div')).toHaveCount(1)
  const link = page.locator('#orders a').filter({ hasText: reference })
  await expect(link).toBeVisible()
  await fitsScreen(page)
  await page.screenshot({ path: info.outputPath('daftar-pesanan.png'), fullPage: true })
  await link.click()
  await expect(page).toHaveURL(detail(id))
  await expect(page.locator('#order-detail')).toContainText('Es <em>dipisah</em>')
  await page.locator('#open-confirm').click()
  await page.locator('#confirm-date').fill('2099-08-15')
  await page.locator('#confirm-time').fill('10:30')
  await page.locator('#confirm-size-0').selectOption('besar')
  await page.locator('#confirm-price-0').fill('9000')
  await page.locator('#confirm-shipping').fill('10000')
  await page.locator('#confirm-adjustment-kind').selectOption('subtract')
  await page.locator('#confirm-adjustment').fill('3000')
  await page.locator('#confirm-reason').fill('Harga acara disepakati')
  await page.locator('#confirm-basis').selectOption('withShipping')
  await expect(page.locator('#confirm-total')).toContainText('275.000')
  await expect(page.locator('#confirm-dp-total')).toContainText('137.500')
  await page.locator('#confirm-basis').selectOption('withoutShipping')
  await expect(page.locator('#confirm-dp-total')).toContainText('132.500')
  await page.locator('#confirm-agreed').check()
  await fitsScreen(page)
  await page.screenshot({ path: info.outputPath('konfirmasi-pesanan.png'), fullPage: true })
  await page.locator('#confirm-save').click()
  await expect(page.locator('#action-preparing')).toBeVisible()
  await expect(page.locator('#order-detail')).toContainText('275.000')
  await expect(page.locator('#order-detail')).toContainText('132.500')
  await fitsScreen(page)
  await page.screenshot({ path: info.outputPath('detail-pesanan.png'), fullPage: true })
  const confirmed = await read(page, id)
  expect(confirmed).toMatchObject({
    status: 'confirmed',
    requestedNeededOn: neededOn,
    requestedNeededTime: null,
    neededOn: '2099-08-15',
    neededTime: '10:30',
    shippingIdr: 10000,
    adjustmentIdr: -3000,
    adjustmentReason: 'Harga acara disepakati',
    finalAmountIdr: 275000,
    depositBasis: 'withoutShipping',
    depositDueIdr: 132500,
    balanceIdr: 275000,
  })
  expect(confirmed.items).toContainEqual(
    expect.objectContaining({
      variantId: 'leci-pending',
      size: 'pending',
      resolvedSize: 'besar',
      resolvedUnitPriceIdr: 9000,
    }),
  )
})

test('pesanan lunas melewati proses, siap dan selesai dengan riwayat yang tetap ada setelah dimuat ulang', async ({
  page,
}) => {
  const { id } = await withPayment(page, 'full')
  await page.goto(detail(id))
  await expect(page.locator('#order-history')).toContainText('DP diterima · Rp125.000')
  await expect(page.locator('#order-history')).toContainText('Pelunasan · Rp125.000')
  await expect(
    page.locator('#order-history strong').filter({ hasText: 'Dikonfirmasi' }),
  ).toHaveCount(1)
  for (const status of ['preparing', 'ready', 'completed']) {
    await page.locator('#action-' + status).click()
    await expect(page.locator('#order-review')).toBeVisible()
    const response = page.waitForResponse(orders + '/' + id + '/transitions')
    await page.locator('#transition-submit').click()
    expect(await (await response).json()).toMatchObject({ status })
  }
  await expect(page.locator('#order-history')).toContainText('Selesai')
  await page.reload()
  await expect(page.locator('#order-history')).toContainText('Selesai')
  await expect(
    page.locator('#action-cancelled, #action-completed, #open-confirm').filter({ visible: true }),
  ).toHaveCount(0)
  const result = await read(page, id)
  expect(result).toMatchObject({ status: 'completed', balanceIdr: 0, netPaidIdr: 250000 })
  expect(result.history.map((event) => event.status)).toEqual([
    'completed',
    'ready',
    'preparing',
    'confirmed',
    'confirmed',
    'confirmed',
    'requested',
  ])
})

test('pembatalan dengan DP memberi peringatan dan menyimpan alasan tanpa mengembalikan dana otomatis', async ({
  page,
}) => {
  const { id } = await withPayment(page, 'deposit')
  const reason = 'Acara dibatalkan pelanggan'
  await page.goto(detail(id))
  await reviewClosure(page, 'cancelled', reason)
  await expect(page.locator('#order-review')).toContainText(/pengembalian|refund/i)
  await fitsScreen(page)
  await page.locator('#transition-submit').click()
  await expect(page.locator('#order-history')).toContainText(reason)
  expect(await read(page, id)).toMatchObject({
    status: 'cancelled',
    version: 4,
    netPaidIdr: 125000,
  })
})

test('respons penolakan hilang setelah tersimpan, muat ulang tanpa mengulangi perubahan', async ({
  page,
}) => {
  const { id } = await fromCustomer(page)
  const reason = 'Kapasitas produksi penuh'
  await page.goto(detail(id))
  await reviewClosure(page, 'rejected', reason)
  let attempts = 0
  await page.route(orders + '/' + id + '/transitions', async (route) => {
    attempts++
    expect((await route.fetch()).status()).toBe(200)
    await route.abort('failed')
  })
  await page.locator('#transition-submit').click()
  await expect(page.locator('#transition-submit')).toBeDisabled()
  await leaveDraft(page, '#order-reload', false)
  await expect(page.locator('#transition-reason')).toHaveValue(reason)
  await leaveDraft(page, '#order-reload', true)
  await expect(page.locator('#order-history')).toContainText(reason)
  expect(attempts).toBe(1)
  expect(await read(page, id)).toMatchObject({ status: 'rejected', version: 2 })
})

test('permintaan kedaluwarsa di tab lain tidak tertimpa oleh konfirmasi versi lama', async ({
  page,
}) => {
  const { id } = await fromCustomer(page)
  await page.goto(detail(id))
  await page.locator('#open-confirm').click()
  await page.locator('#confirm-agreed').check()
  const other = await page.context().newPage()
  const reason = 'Batas konfirmasi terlewati'
  await other.goto(detail(id))
  await reviewClosure(other, 'expired', reason)
  await other.locator('#transition-submit').click()
  await expect(other.locator('#order-history')).toContainText(reason)
  await other.close()

  const conflict = page.waitForResponse(orders + '/' + id + '/confirm')
  await page.locator('#confirm-save').click()
  expect((await conflict).status()).toBe(409)
  await expect(page.locator('#confirm-error')).toBeVisible()
  await leaveDraft(page, '#confirm-reload', true)
  await expect(page.locator('#order-history')).toContainText(reason)
  await expect(page.locator('#open-confirm')).toBeHidden()
  expect(await read(page, id)).toMatchObject({
    status: 'expired',
    version: 2,
    finalAmountIdr: null,
  })
})

test('dasbor, pencarian manual dan filter tetap mengarah ke permintaan yang tepat', async ({
  page,
}, info) => {
  const { reference, id } = await fromCustomer(page)
  await page.goto(admin)
  await page.locator('#pending').click()
  await expect(page.locator('#filter-status')).toHaveValue('requested')
  await page.locator('#filter-from').fill('2099-10-31')
  await page.locator('#filter-to').fill('2099-10-01')
  await page.locator('#lookup button[type=submit]').click()
  await expect(page.locator('#status')).toContainText('Tanggal akhir')
  await expect(page.locator('#orders a')).toHaveCount(0)
  await page.locator('#lookup button[type=reset]').click()
  await expect(page.locator('#filter-status')).toHaveValue('')
  await page.locator('#order-manual-link').click()
  await page.locator('#manual-reference').fill(reference)
  await page.locator('#manual-search').click()
  await expect(page.locator('#orders a')).toHaveCount(1)
  await page.locator('#orders a').click()
  await expect(page).toHaveURL(detail(id))
  await page.locator('#open-confirm').click()
  await page.locator('#confirm-time').fill('08:45')
  await leaveDraft(page, '#confirm-back', false)
  await expect(page).toHaveURL(list + '#konfirmasi/' + id)
  await expect(page.locator('#confirm-time')).toHaveValue('08:45')
  await leaveDraft(page, '#confirm-back', true)
  await page.locator('#order-detail .order-back').click()
  await expect(page.locator('#reference')).toHaveValue(reference)
  await expect(page.locator('#orders a')).toHaveCount(1)
  const widths = info.project.name === 'hp' ? [320, 360, 430] : [768, 921, 1024, 1280]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    await fitsScreen(page)
  }
})

test('perubahan katalog tidak menghapus pilihan pesanan manual atau menyimpan otomatis', async ({
  page,
}) => {
  await page.goto(list + '#baru')
  await page.locator('#manual-variant').selectOption('original-medium')
  await page.locator('#manual-qty').fill('3')
  await page.locator('#manual-date').fill(neededOn)
  await page.locator('#manual-notes').fill('Tanpa gula')
  let attempts = 0
  await page.route(orders, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    attempts++
    return route.fulfill({
      status: 409,
      json: { code: 'catalogChanged', error: 'Katalog berubah.' },
    })
  })
  await page.locator('#manual-save').click()
  await expect(page.locator('#manual-error')).toHaveText('Katalog berubah.')
  await page.locator('#manual-reload').click()
  await expect(page.locator('#manual-save')).toBeEnabled()
  await expect(page.locator('#manual-variant')).toHaveValue('original-medium')
  await expect(page.locator('#manual-notes')).toHaveValue('Tanpa gula')
  await expect(page.locator('#manual-status')).toContainText('15.000')
  expect(attempts).toBe(1)
})
