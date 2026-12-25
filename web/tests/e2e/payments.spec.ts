import { randomUUID } from 'node:crypto'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import type { Header, PaymentReader } from '../../src/contracts/order-view'
import { admin, loginApi } from './admin'

const dashboard = admin + '/pembayaran'
const orders = admin + '/api/orders'
const merchant = () => 'QR-' + randomUUID().slice(0, 13).toUpperCase()
const before = '2025-12-31T23:59:59'
const after = '2026-01-01T00:00:01'
const epoch = (wib: string) => Date.parse(wib + '+07:00') / 1000
type Ledger = Awaited<ReturnType<PaymentReader['history']>>

test.beforeEach(async ({ page }) => {
  await loginApi(page.request)
})

// Semua pesanan dibuat lewat API admin pada D1 uji. Gunakan versi katalog aktif
// agar skenario tetap mandiri bila dijalankan setelah pengujian produk.
async function prepare(page: Page) {
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  const { catalogVersion, policyVersion } = await (
    await page.request.get(orders + '/catalog')
  ).json()
  async function post(url: string, data: object, status: number) {
    const result = await page.request.post(url, {
      headers: { Origin: admin, 'X-CSRF-Token': csrfToken, 'Idempotency-Key': randomUUID() },
      data,
    })
    expect(result.status()).toBe(status)
    return result.json()
  }
  const { id, reference }: Header = await post(
    orders,
    {
      catalogVersion,
      policyVersion,
      manualChannel: 'whatsapp',
      purpose: 'acara',
      delivery: 'ambil',
      neededOn: '2099-08-14',
      notes: '',
      items: [{ variantId: 'original-medium', qty: 50 }],
    },
    201,
  )
  const api = orders + '/' + id
  const endpoint = api + '/payments'
  const confirmed = await post(
    api + '/confirm',
    { version: 1, shippingIdr: 0, depositDueIdr: 125000 },
    200,
  )
  expect(confirmed).toMatchObject({ version: 2, finalAmountIdr: 250000, status: 'confirmed' })
  return {
    id,
    reference,
    endpoint,
    detail: dashboard + '#detail/' + id,
    order: admin + '/pesanan#detail/' + id,
    async ledger(): Promise<Ledger> {
      const response = await page.request.get(endpoint)
      expect(response.status()).toBe(200)
      expect(response.headers()['cache-control']).toContain('no-store')
      return response.json()
    },
    async deposit(merchantReference = merchant()): Promise<string> {
      const saved = await post(
        endpoint,
        {
          version: 2,
          type: 'deposit',
          merchantVerified: true,
          merchantReference,
          amountIdr: 125000,
          paidAt: epoch(before),
        },
        201,
      )
      return saved.id
    },
    cancel: () =>
      post(
        api + '/transitions',
        { version: 3, status: 'cancelled', reason: 'Acara dibatalkan' },
        200,
      ),
  }
}

type Prepared = Awaited<ReturnType<typeof prepare>>
const payment = (page: Page, id: string) =>
  page.locator('#payment-history [data-payment-id="' + id + '"]')

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  await page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true })
}

async function fillReceipt(page: Page, reference: string, time = before) {
  await page.locator('#pay-reference').fill(reference)
  await page.locator('#pay-time').fill(time)
  await page.locator('#pay-verified').check()
}

async function submit(page: Page, data: Prepared, status = 201, selector = '#pay-save') {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url() === data.endpoint && r.request().method() === 'POST'),
    page.locator(selector).click(),
  ])
  expect(response.status()).toBe(status)
  if (!response.ok()) {
    await expect(page.locator('#pay-error')).toBeVisible()
    return
  }
  const saved = await response.json()
  expect(saved.orderId).toBe(data.id)
  await expect(page).toHaveURL(data.detail)
  await expect(payment(page, saved.id)).toBeVisible()
}

test('dari pesanan ke DP dan pelunasan QRIS lintas bulan WIB, lalu cari kembali riwayatnya', async ({
  page,
}, info) => {
  const data = await prepare(page)
  const dp = merchant(),
    final = merchant()
  await page.goto(data.order)
  await page.locator('#record-deposit').click()
  await expect(page.locator('#pay-amount')).toHaveValue('125000')
  await fillReceipt(page, dp.toLowerCase())
  await expect(page.locator('#pay-balance')).toContainText('125.000')
  await capture(page, info, 'uang-muka')
  await submit(page, data)
  await expect(page.locator('#payment-summary')).toContainText('125.000')
  await expect(page.locator('#payment-history')).toContainText(dp)
  await expect(page.locator('#record-deposit')).toBeHidden()
  await page.locator('#record-settlement').click()
  await expect(page.locator('#pay-amount')).toHaveValue('125000')
  await fillReceipt(page, final, after)
  await expect(page.locator('#pay-balance')).toContainText('Rp0')
  await submit(page, data)
  await expect(page.locator('#payment-detail')).toContainText(/lunas/i)
  await expect(page.locator('#payment-summary')).toContainText('Rp0')
  await expect(page.locator('#payment-history')).toContainText(final)
  const ledger = await data.ledger()
  expect(ledger).toMatchObject({
    version: 4,
    netPaidIdr: 250000,
    balanceIdr: 0,
    paymentStatus: 'paid',
    total: 2,
    payments: [
      { type: 'settlement', merchantReference: final, paidAt: epoch(after), amountIdr: 125000 },
      { type: 'deposit', merchantReference: dp, paidAt: epoch(before), amountIdr: 125000 },
    ],
  })
  await capture(page, info, 'riwayat-pembayaran')
  await page.goto(dashboard)
  await expect(page.locator('#results')).toContainText('Kas bersih')
  await capture(page, info, 'pembayaran')
  await page.locator('#payment-code').fill(data.reference.toLowerCase())
  await page.locator('#payment-code').press('Enter')
  await expect(page).toHaveURL(data.detail)
  await expect(page.locator('#payment-history')).toContainText(dp)
  await expect(page.locator('#payment-history')).toContainText(final)
  await page.goto(data.order)
  await expect(page.locator('#order-history')).toContainText('Pelunasan · Rp125.000')
  await page.locator('#view-payments').click()
  await expect(page).toHaveURL(data.detail)
})

test('koreksi berkali-kali memakai nominal terbaru dan tetap menyimpan penerimaan asli', async ({
  page,
}, info) => {
  const data = await prepare(page)
  const receipt = await data.deposit()
  await page.goto(data.detail)
  const correct = payment(page, receipt).locator('[data-action="adjustment"]')
  await correct.click()
  await page.locator('#pay-amount').fill('120000')
  await page.locator('#pay-time').fill(after)
  await page.locator('#pay-reason').fill('Nominal salah ketik')
  await page.locator('#pay-verified').check()
  await expect(page.locator('#pay-delta')).toContainText('5.000')
  await expect(page.locator('#pay-balance')).toContainText('130.000')
  await capture(page, info, 'koreksi-pembayaran')
  await submit(page, data)
  await expect(page.locator('#payment-summary')).toContainText('130.000')
  await correct.click()
  await expect(page.locator('#pay-amount')).toHaveValue('120000')
  await page.locator('#pay-amount').fill('122000')
  await page.locator('#pay-time').fill('2026-01-01T00:01:01')
  await page.locator('#pay-reason').fill('Cocokkan ulang dengan mutasi')
  await page.locator('#pay-verified').check()
  await expect(page.locator('#pay-balance')).toContainText('128.000')
  await submit(page, data)
  expect(await data.ledger()).toMatchObject({
    total: 3,
    version: 5,
    netPaidIdr: 122000,
    balanceIdr: 128000,
    payments: [
      { type: 'adjustment', amountIdr: 2000, relatedPaymentId: receipt },
      { type: 'adjustment', amountIdr: -5000, relatedPaymentId: receipt },
      {
        id: receipt,
        type: 'deposit',
        amountIdr: 125000,
        correctedIdr: 122000,
        refundableIdr: 122000,
      },
    ],
  })
})

test('pengembalian atas pesanan batal dibatasi sisa dana dan koreksinya tetap terkait dengan pengembalian', async ({
  page,
}, info) => {
  const data = await prepare(page)
  const receipt = await data.deposit()
  await data.cancel()
  await page.goto(data.detail)
  await expect(payment(page, receipt)).toBeVisible()
  await expect(
    page.locator('#record-deposit, #record-settlement').filter({ visible: true }),
  ).toHaveCount(0)
  const refund = payment(page, receipt).locator('[data-action="refund"]')
  await refund.click()
  await page.locator('#pay-amount').fill('125001')
  await page.locator('#pay-reason').fill('Pengembalian atas permintaan pelanggan')
  await page.locator('#pay-time').fill(after)
  await page.locator('#pay-verified').check()
  await page.locator('#pay-save').click()
  await expect(page.locator('#pay-error')).toBeVisible()
  expect(await data.ledger()).toMatchObject({
    version: 4,
    total: 1,
    balanceIdr: null,
    netPaidIdr: 125000,
  })
  await page.locator('#pay-amount').fill('125000')
  await expect(page.locator('#pay-verified')).not.toBeChecked()
  await page.locator('#pay-verified').check()
  await capture(page, info, 'pengembalian-dana')
  await submit(page, data)
  const ledger = await data.ledger()
  expect(ledger).toMatchObject({
    status: 'cancelled',
    total: 2,
    netPaidIdr: 0,
    balanceIdr: null,
    payments: [
      { type: 'refund', amountIdr: -125000, relatedPaymentId: receipt, merchantReference: null },
      { type: 'deposit', refundableIdr: 0 },
    ],
  })
  const returned = ledger.payments[0]!.id
  await payment(page, returned).locator('[data-action="adjustment"]').click()
  await page.locator('#pay-amount').fill('120000')
  await page.locator('#pay-time').fill('2026-01-01T00:05:01')
  await page.locator('#pay-reason').fill('Dana keluar sebenarnya lebih kecil')
  await page.locator('#pay-verified').check()
  await submit(page, data)
  expect(await data.ledger()).toMatchObject({
    status: 'cancelled',
    total: 3,
    netPaidIdr: 5000,
    balanceIdr: null,
    payments: [
      { type: 'adjustment', amountIdr: 5000, relatedPaymentId: returned },
      { type: 'refund', amountIdr: -125000, correctedIdr: -120000 },
      { type: 'deposit', refundableIdr: 5000 },
    ],
  })
  await expect(refund).toBeVisible()
})

test('respons DP hilang sesudah tersimpan, coba lagi eksplisit dengan kunci dan isi semula', async ({
  page,
}) => {
  const data = await prepare(page)
  const reference = merchant()
  await page.goto(data.detail)
  await page.locator('#record-deposit').click()
  await fillReceipt(page, reference)
  const sends: { key: string | undefined; body: string | null }[] = []
  await page.route(data.endpoint, async (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    sends.push({ key: request.headers()['idempotency-key'], body: request.postData() })
    if (sends.length === 1) {
      expect((await route.fetch()).status()).toBe(201)
      return route.abort('failed')
    }
    return route.continue()
  })
  await page.locator('#pay-save').click()
  await expect(page.locator('#pay-error')).toBeVisible()
  await expect(page.locator('#pay-amount')).toBeDisabled()
  await expect(page.locator('#pay-reference')).toBeDisabled()
  expect(sends).toHaveLength(1)
  expect(sends[0]?.key).toBeTruthy()
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    reference,
  )
  await submit(page, data, 200, '#pay-retry')
  expect(sends).toHaveLength(2)
  expect(sends[1]).toEqual(sends[0])
  expect(await data.ledger()).toMatchObject({ version: 3, total: 1, netPaidIdr: 125000 })
})

test('kelebihan pembayaran tetap terlihat sampai pengembaliannya dicatat', async ({ page }) => {
  const data = await prepare(page)
  await page.goto(data.detail)
  await page.locator('#record-settlement').click()
  await page.locator('#pay-amount').fill('255000')
  await fillReceipt(page, merchant())
  await expect(page.locator('#pay-warning')).toBeVisible()
  await expect(page.locator('#pay-balance')).toContainText('5.000')
  await submit(page, data)
  const excess = await data.ledger()
  expect(excess).toMatchObject({
    paymentStatus: 'review',
    balanceIdr: -5000,
    netPaidIdr: 255000,
    total: 1,
  })
  const receipt = excess.payments[0]!.id
  await payment(page, receipt).locator('[data-action="refund"]').click()
  const reference = merchant()
  await page.locator('#pay-amount').fill('5000')
  await page.locator('#pay-reason').fill('Kelebihan pembayaran dikembalikan')
  await fillReceipt(page, reference, after)
  await submit(page, data)
  expect(await data.ledger()).toMatchObject({
    status: 'confirmed',
    paymentStatus: 'paid',
    balanceIdr: 0,
    netPaidIdr: 250000,
    total: 2,
    payments: [
      { type: 'refund', relatedPaymentId: receipt, merchantReference: reference, amountIdr: -5000 },
      { id: receipt, type: 'settlement', amountIdr: 255000, refundableIdr: 250000 },
    ],
  })
})

test('formulir lama tidak menimpa DP yang sudah dicatat di tempat lain', async ({ page }) => {
  const data = await prepare(page)
  await page.goto(data.order)
  await page.locator('#record-deposit').click()
  await fillReceipt(page, merchant())
  const original = await data.deposit()
  await submit(page, data, 409)
  await expect(page.locator('#pay-save')).toBeDisabled()
  await Promise.all([
    page.waitForEvent('dialog').then((dialog) => dialog.accept()),
    page.locator('#pay-reload').click(),
  ])
  await expect(payment(page, original)).toBeVisible()
  expect(await data.ledger()).toMatchObject({ version: 3, total: 1, netPaidIdr: 125000 })
})

test('referensi merchant lintas pesanan tetap unik tanpa membedakan kapitalisasi', async ({
  page,
}) => {
  const first = await prepare(page)
  const reference = merchant()
  await first.deposit(reference)
  const second = await prepare(page)
  await page.goto(second.detail)
  await page.locator('#record-deposit').click()
  await fillReceipt(page, reference.toLowerCase())
  await submit(page, second, 409)
  await expect(page.locator('#pay-reload')).toBeVisible()
  expect(await second.ledger()).toMatchObject({ version: 2, total: 0, netPaidIdr: 0 })
  expect(await first.ledger()).toMatchObject({ version: 3, total: 1, netPaidIdr: 125000 })
})

test('jam HP salah, rupiah pecahan dan mutasi yang belum diperiksa tidak mengirim pencatatan', async ({
  page,
}) => {
  const data = await prepare(page)
  await page.clock.install({ time: new Date('2040-01-01T00:00:00Z') })
  let writes = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url() === data.endpoint) writes++
  })
  await page.goto(data.detail)
  await page.locator('#record-deposit').click()
  await fillReceipt(page, merchant(), '2039-02-01T09:30:01')
  const submitInvalid = async () => {
    await page.locator('#pay-save').click()
    await expect(page.locator('#pay-error')).toBeVisible()
    expect(writes).toBe(0)
  }
  await submitInvalid()
  await page.locator('#pay-time').fill(before)
  await page.locator('#pay-amount').fill('123,50')
  await page.locator('#pay-verified').check()
  await submitInvalid()
  await page.locator('#pay-amount').fill('125000')
  await expect(page.locator('#pay-verified')).not.toBeChecked()
  await submitInvalid()
  expect(await data.ledger()).toMatchObject({ total: 0, version: 2 })
})

test('riwayat privat memerlukan sesi dan koreksi memerlukan login baru', async ({
  page,
  request,
}) => {
  const data = await prepare(page)
  const receipt = await data.deposit()
  expect((await request.get(data.endpoint)).status()).toBe(401)
  expect((await request.get(new URL(data.endpoint).pathname)).status()).toBe(404)
  await page.route(admin + '/api/session', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ json: { ...(await response.json()), correctionUntil: 1 } })
  })
  await page.goto(data.detail)
  await payment(page, receipt).locator('[data-action="adjustment"]').click()
  await expect(page.locator('#payment-reauth')).toContainText(/masuk kembali/i)
  await expect(page.locator('#pay-form')).toBeHidden()
  await page.context().clearCookies()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Masuk sebagai pemilik lokal' })).toBeVisible()
  await expect(page.locator('#payment-detail,#payment-history,#pay-form')).toHaveCount(0)
})

test('penerimaan lain setelah lunas memakai referensi baru dan dapat dikembalikan sendiri', async ({
  page,
}) => {
  const data = await prepare(page)
  await page.goto(data.detail)
  await page.locator('#record-settlement').click()
  await fillReceipt(page, merchant())
  await submit(page, data)
  await expect(page.locator('#record-settlement')).toHaveCount(0)
  await page.locator('#record-additional').click()
  await expect(page.locator('#pay-amount')).toHaveValue('')
  await page.locator('#pay-amount').fill('50.000')
  const second = merchant()
  await fillReceipt(page, second, after)
  await expect(page.locator('#pay-warning')).toContainText('melebihi')
  await submit(page, data)
  const ledger = await data.ledger()
  expect(ledger).toMatchObject({ netPaidIdr: 300000, balanceIdr: -50000, paymentStatus: 'review' })
  const extra = ledger.payments.find((p) => p.merchantReference === second)!
  await payment(page, extra.id).locator('[data-action=refund]').click()
  await page.locator('#pay-amount').fill('50000')
  await page.locator('#pay-reason').fill('Transfer kedua dikembalikan')
  await page.locator('#pay-verified').check()
  await submit(page, data)
  expect(await data.ledger()).toMatchObject({
    balanceIdr: 0,
    netPaidIdr: 250000,
    paymentStatus: 'paid',
    payments: expect.arrayContaining([
      expect.objectContaining({ type: 'refund', relatedPaymentId: extra.id, amountIdr: -50000 }),
      expect.objectContaining({ id: extra.id, refundableIdr: 0 }),
      expect.objectContaining({ amountIdr: 250000, refundableIdr: 250000 }),
    ]),
  })
})

test('batas autentikasi terlampaui sewaktu mengisi koreksi mengunci data dan menyediakan jalan masuk ulang', async ({
  page,
}) => {
  const data = await prepare(page)
  const id = await data.deposit()
  await page.goto(data.detail)
  await payment(page, id).locator('[data-action=adjustment]').click()
  await page.locator('#pay-amount').fill('120000')
  await page.locator('#pay-reason').fill('Nominal berbeda')
  await page.locator('#pay-verified').check()
  await page.route(data.endpoint, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 403,
          headers: { 'X-Admin-Reauth': 'required' },
          json: { error: 'Masuk kembali' },
        })
      : route.continue(),
  )
  await page.locator('#pay-save').click()
  await expect(page.locator('#session-title')).toHaveText('Masuk kembali')
  await expect(page.locator('#pay-form, #payment-history, #payment-detail')).toHaveCount(0)
  expect(await data.ledger()).toMatchObject({ total: 1, netPaidIdr: 125000 })
  await page.locator('#retry-session').click()
  await expect(page).toHaveURL(admin + '/login')
  await expect(page.getByRole('button', { name: 'Masuk sebagai pemilik lokal' })).toBeVisible()
})
