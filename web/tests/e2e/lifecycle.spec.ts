import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

import { admin, loginApi } from './admin'

test('respons simpan hilang sesudah commit tetap menghasilkan satu permintaan', async ({
  page,
  request,
}) => {
  let firstKey = ''
  let saved = ''
  await page.route('**/api/orders?summary=1', async (route) => {
    const key = route.request().headers()['idempotency-key']!
    if (!firstKey) {
      firstKey = key
      const result = await route.fetch()
      expect(result.status()).toBe(201)
      saved = (await result.json()).reference
      await route.abort('failed')
    } else {
      expect(key).toBe(firstKey)
      await route.continue()
    }
  })
  await page.goto('/pesan')
  await page.getByRole('button', { name: 'Tambah ke pesanan' }).click()
  await page.locator('#date').fill('2099-05-14')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await page.locator('#save').click()
  await expect(page.locator('#failed')).toContainText('belum diketahui')
  await expect(page.locator('#edit')).toBeDisabled()
  await page.locator('#save').click()
  expect(saved).toMatch(/^D17-/)
  await expect(page.locator('#reference')).toHaveText(saved)
  await loginApi(request)
  const lookup = await request.get(admin + '/api/orders?reference=' + saved)
  expect((await lookup.json()).total).toBe(1)
})

test('satu permintaan dari keranjang sampai pelunasan dan laporan WIB', async ({
  page,
  request,
}) => {
  await page.goto('/pesan?rasa=original')
  await expect(page.locator('#variant')).toHaveValue('original-medium')
  await page.locator('#qty').fill('50')
  await page.getByRole('button', { name: 'Tambah ke pesanan' }).click()
  await page.locator('input[name=purpose][value=acara]').check()
  await page.locator('#date').fill('2099-01-07')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await page.locator('#save').click()
  await expect(page.locator('#saved-total')).toContainText('250.000')
  const reference = await page.locator('#reference').innerText()
  await loginApi(request)
  const { csrfToken } = await (await request.get(admin + '/api/session')).json()
  expect(csrfToken).toBeTruthy()
  const headers = { 'X-CSRF-Token': csrfToken, Origin: admin }
  const query = await request.get(admin + '/api/orders?reference=' + reference)
  const { orders } = await query.json()
  expect(orders).toHaveLength(1)
  const base = admin + '/api/orders/' + orders[0].id
  const confirm = await request.post(base + '/confirm', {
    headers,
    data: { version: 1, shippingIdr: 0, depositDueIdr: 125000 },
  })
  expect(await confirm.json()).toMatchObject({
    status: 'confirmed',
    version: 2,
    finalAmountIdr: 250000,
  })
  const record = async (type: string, version: number) => {
    const key = randomUUID()
    const options = {
      headers: { ...headers, 'Idempotency-Key': key },
      data: {
        type,
        version,
        paidAt: Math.floor(Date.now() / 1000) - 1,
        amountIdr: 125000,
        merchantReference: randomUUID(),
        merchantVerified: true,
      },
    }
    const first = await request.post(base + '/payments', options)
    expect(first.status()).toBe(201)
    const replay = await request.post(base + '/payments', options)
    expect(replay.status()).toBe(200)
    expect(await replay.json()).toEqual(await first.json())
  }
  await record('deposit', 2)
  expect(await (await request.get(base)).json()).toMatchObject({ balanceIdr: 125000, version: 3 })
  const transition = async (status: string, version: number) => {
    const r = await request.post(base + '/transitions', { headers, data: { version, status } })
    expect(await r.json()).toMatchObject({ status, version: version + 1 })
  }
  await transition('preparing', 3)
  await transition('ready', 4)
  await record('settlement', 5)
  await transition('completed', 6)
  const detail = await (await request.get(base)).json()
  expect(detail).toMatchObject({ balanceIdr: 0, netPaidIdr: 250000, paymentStatus: 'paid' })
  expect(detail.history).toHaveLength(7)
  const month = new Date((detail.completedAt + 7 * 3600) * 1000).toISOString().slice(0, 7)
  const report = await (
    await request.get(admin + '/api/reports/sales?month=' + month + '&limit=100')
  ).json()
  expect(report.rows).toContainEqual(expect.objectContaining({ reference, finalAmountIdr: 250000 }))
  await loginApi(page.request)
  await page.goto(admin + '/laporan?period=' + month)
  const sale = page.locator('#report-orders details').filter({ hasText: reference })
  await expect(sale.locator('summary')).toContainText('50 cup')
  if (!(await sale.evaluate((el) => el.hasAttribute('open')))) await sale.locator('summary').click()
  await expect(sale.locator('.sale-body')).toContainText('Rp250.000')
  await expect(sale.locator('.sale-body')).toContainText('DP')
  await expect(sale.locator('.sale-body')).toContainText('Pelunasan')
  await sale.locator('a.button').click()
  await expect(page.locator('#payment-detail')).toContainText(reference)
  expect((await request.get('/api/orders/' + orders[0].id)).status()).toBe(404)
})
