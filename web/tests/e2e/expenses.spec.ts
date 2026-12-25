import { randomUUID } from 'node:crypto'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import type { ExpenseEntry } from '../../src/contracts/expenses'
import { admin, loginApi } from './admin'

const api = admin + '/api/expenses'
const url = (period: string) => admin + '/laporan?period=' + period
// Kedua ukuran layar menggunakan D1 yang sama. Pisahkan bulan dan tahun pengujian.
const dateFor = (info: TestInfo, year: number) =>
  year + (info.project.name === 'hp' ? '-09-01' : '-03-01')
const epoch = (date: string) => Date.parse(date + 'T00:00:01+07:00') / 1000
const note = 'Gula pasir 3 kg'

test.beforeEach(async ({ page }) => {
  await loginApi(page.request)
})

async function fill(page: Page, date: string) {
  await page.locator('#expense-category').selectOption('ingredients')
  await page.locator('#expense-amount').fill('45.000')
  await page.locator('#expense-time').fill(date + 'T00:00:01')
  await page.locator('#expense-note').fill(note)
}

async function save(page: Page, endpoint: string, retry = false): Promise<ExpenseEntry> {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url() === endpoint && r.request().method() === 'POST'),
    page.locator(retry ? '#expense-retry' : '#expense-save').click(),
  ])
  expect(response.status()).toBe(retry ? 200 : 201)
  await expect(page.locator('#expense-form')).toBeHidden()
  await expect(page.locator('#expense-success')).toBeVisible()
  return response.json()
}

async function totals(page: Page, active: boolean) {
  await expect(page.locator('#results')).toBeVisible()
  await expect(page.locator('#results')).not.toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('#report-spent')).toHaveText(active ? 'Rp45.000' : 'Rp0')
  await expect(page.locator('#report-net')).toHaveText(active ? '−Rp45.000' : 'Rp0')
  await expect(page.locator('#report-profit')).toHaveText(active ? '−Rp45.000' : 'Rp0')
  await expect(page.locator('#report-sales')).toHaveText('Rp0')
  const categories = page.locator('#report-categories')
  if (active) {
    await expect(categories).toContainText('Bahan baku (1)')
    await expect(categories).toContainText('Rp45.000')
  } else await expect(categories).not.toContainText('Bahan baku')
}

test('biaya masuk ke hari dan bulan WIB yang benar, pembatalan mengembalikan saldo tanpa menghapus riwayat', async ({
  page,
}, info) => {
  const date = dateFor(info, 2002)
  await page.goto(url(date))
  await totals(page, false)
  await page.locator('#report-add').click()
  await fill(page, date)
  await expect(page.locator('#expense-preview')).toContainText('Rp45.000')
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  await page
    .locator('#report-expenses')
    .screenshot({ path: info.outputPath('catat-pengeluaran.png') })
  const entry = await save(page, api)
  expect(entry).toMatchObject({
    category: 'ingredients',
    spentAt: epoch(date),
    amountIdr: 45000,
    note,
    voidedAt: null,
  })
  const row = page.locator('[data-expense-id="' + entry.id + '"]')
  await expect(row).toContainText(note)
  await totals(page, true)
  await page.locator('button[data-length="7"]').click()
  await expect(page.locator('#report-period')).toHaveValue(date.slice(0, 7))
  await totals(page, true)
  await page.locator('#report-prev').click()
  await totals(page, false)
  await expect(row).toHaveCount(0)
  await page.locator('#report-next').click()
  await totals(page, true)
  await row.locator('[data-action="void"]').click()
  await expect(page.locator('#expense-detail')).toContainText(note)
  await page.locator('#report-prev').click()
  await expect(page.locator('#report-period')).toHaveValue(date.slice(0, 7))
  await expect(page.locator('#report-message')).toContainText('sebelum mengganti periode')
  await page.locator('#expense-save').click()
  await expect(page.locator('#expense-reason')).toHaveAttribute('aria-invalid', 'true')
  const reason = 'Salah catat pembelian'
  await page.locator('#expense-reason').fill(reason)
  const cancelled = await save(page, api + '/' + entry.id + '/void')
  expect(cancelled).toMatchObject({ id: entry.id, voidReason: reason, note })
  expect(cancelled.voidedAt).toBeGreaterThan(0)
  await totals(page, false)
  await expect(row).toContainText(reason)
  await expect(row.locator('[data-action="void"]')).toHaveCount(0)
  await page.goto(url(date))
  await expect(row).toContainText('Dibatalkan')
  await totals(page, false)
})

test('respons pengeluaran hilang sesudah dicatat, pengguna dapat mengulang kunci dan isi semula', async ({
  page,
}, info) => {
  const date = dateFor(info, 2003)
  await page.goto(url(date))
  await page.locator('#expense-open').click()
  await fill(page, date)
  const sends: { key: string | undefined; body: string | null }[] = []
  await page.route(api, async (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    sends.push({ key: request.headers()['idempotency-key'], body: request.postData() })
    if (sends.length === 1) {
      expect((await route.fetch()).status()).toBe(201)
      return route.abort('failed')
    }
    return route.continue()
  })
  await page.locator('#expense-save').click()
  await expect(page.locator('#expense-error')).toContainText('belum diketahui')
  await expect(page.locator('#expense-note')).toBeDisabled()
  await expect(page.locator('#expense-amount')).toBeDisabled()
  await totals(page, true)
  await expect(page.locator('#report-export')).toBeEnabled()
  expect(sends).toHaveLength(1)
  expect(sends[0]?.key).toBeTruthy()
  await save(page, api, true)
  expect(sends).toHaveLength(2)
  expect(sends[1]).toEqual(sends[0])
  await totals(page, true)
  await expect(page.locator('#expense-list li')).toHaveCount(1)
  const list = await page.request.get(api + '?period=' + date)
  expect(list.headers()['cache-control']).toContain('no-store')
  expect(await list.json()).toMatchObject({ total: 1, rows: [{ note }] })
})

test('formulir menolak kategori kosong, rupiah pecahan, jam masa depan dan catatan kosong sebelum mengirim', async ({
  page,
}, info) => {
  const date = dateFor(info, 2004)
  let writes = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url() === api) writes++
  })
  await page.goto(url(date))
  await page.locator('#expense-open').click()
  async function invalid(field: string) {
    await page.locator('#expense-save').click()
    await expect(page.locator('#expense-' + field)).toBeFocused()
    await expect(page.locator('#expense-error')).toBeVisible()
    expect(writes).toBe(0)
  }
  await invalid('category')
  await fill(page, date)
  await page.locator('#expense-amount').fill('125,50')
  await invalid('amount')
  await page.locator('#expense-amount').fill('12500')
  await page.locator('#expense-time').fill('2099-01-01T02:00')
  await invalid('time')
  await page.locator('#expense-time').fill(date + 'T15:30')
  await page.locator('#expense-note').fill('  ')
  await invalid('note')
  await Promise.all([
    page.waitForEvent('dialog').then((dialog) => dialog.accept()),
    page.locator('#expense-cancel').click(),
  ])
  await expect(page.locator('#expense-form')).toBeHidden()
  await totals(page, false)
})

test('isian pengeluaran terlindung saat periode berubah atau keluar, data privat dibersihkan saat sesi berakhir', async ({
  page,
}, info) => {
  const date = dateFor(info, 2004)
  await page.clock.install()
  await page.goto(url(date))
  await totals(page, false)
  await page.locator('#expense-open').click()
  await fill(page, date)
  await page.locator('#report-prev').click()
  await expect(page.locator('#report-message')).toContainText('sebelum mengganti periode')
  await expect(page.locator('#report-period')).toHaveValue(date)
  await expect(page.locator('#expense-note')).toHaveValue(note)
  await Promise.all([
    page.waitForEvent('dialog').then((dialog) => dialog.dismiss()),
    page.locator('#logout').click(),
  ])
  await expect(page.locator('#expense-note')).toHaveValue(note)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    note,
  )
  await page.context().clearCookies()
  await page.clock.fastForward(61000)
  await expect(page.locator('#sign-in')).toBeVisible()
  await expect(page.locator('#expense-note,#expense-list,#report-profit')).toHaveCount(0)
})

test('paginasi biaya mempertahankan total periode dan menampilkan catatan sebagai teks', async ({
  page,
}, info) => {
  const date = dateFor(info, 2004).slice(0, 8) + '02'
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  for (let i = 0; i < 11; i++) {
    const result = await page.request.post(api, {
      headers: { Origin: admin, 'X-CSRF-Token': csrfToken, 'Idempotency-Key': randomUUID() },
      data: {
        category: 'packaging',
        amountIdr: 1000,
        spentAt: epoch(date) + i,
        note: 'Cup <b>' + i + '</b>',
      },
    })
    expect(result.status()).toBe(201)
  }
  await page.goto(url(date))
  const list = page.locator('#expense-list')
  await expect(list.locator('li')).toHaveCount(10)
  await expect(list.locator('li').first()).toContainText('Cup <b>10</b>')
  await expect(list.locator('b')).toHaveCount(0)
  await expect(page.locator('#report-spent')).toHaveText('Rp11.000')
  await page.locator('#expense-next').click()
  await expect(list.locator('li')).toHaveCount(1)
  await expect(list).toContainText('Cup <b>0</b>')
  await expect(page.locator('#expense-next')).toBeDisabled()
  await expect(page.locator('#report-spent')).toHaveText('Rp11.000')
  await page.locator('#expense-prev').click()
  await expect(list.locator('li')).toHaveCount(10)
})
