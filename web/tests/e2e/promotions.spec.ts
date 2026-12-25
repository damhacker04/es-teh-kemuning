import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { admin, loginApi } from './admin'

async function createForm(page: Page, title: string) {
  await loginApi(page.request)
  await page.goto(admin + '/promo')
  await page.getByLabel('Judul', { exact: true }).fill(title)
  await page.getByLabel('Pesan untuk pelanggan').fill('Informasi <em>acara</em> akhir pekan.')
  await page.getByLabel('Mulai tayang').fill('2098-01-01T00:00')
  await page.getByLabel('Akhir tayang').fill('2098-01-08T00:00')
  await expect(page.locator('#promo-headline')).toHaveText(title)
  await expect(page.locator('#promo-message em')).toHaveCount(0)
}

async function archive(page: Page) {
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Arsipkan promo' }).click()
  await expect(page.locator('#promo-feedback')).toHaveText('Promo diarsipkan.')
}

test('draf, penjadwalan WIB, publikasi, penarikan dan arsip promo', async ({ page, request }) => {
  const title = 'Acara ' + randomUUID()
  const visible = async () => {
    const store = await (await request.get('/api/storefront')).json()
    return store.promotions.some((p: { title: string }) => p.title === title)
  }
  await createForm(page, title)
  const save = page.locator('#promo-save')
  const row = page.locator('.promo-row').filter({ hasText: title })
  const end = page.getByLabel('Akhir tayang')
  await end.fill('2098-01-01T00:00')
  await save.click()
  await expect(end).toHaveJSProperty('validationMessage', 'Waktu akhir harus sesudah waktu mulai.')
  await end.fill('2098-01-08T00:00')
  await save.click()
  await expect(row).toContainText('Draf')
  expect(await visible()).toBe(false)
  await page.getByRole('switch').check()
  await page.getByRole('button', { name: 'Jadwalkan promo' }).click()
  await expect(row).toContainText('Terjadwal')
  const { promotions } = await (await page.request.get(admin + '/api/promotions')).json()
  expect(promotions).toContainEqual(
    expect.objectContaining({
      title,
      published: true,
      startsAt: Date.parse('2097-12-31T17:00Z') / 1000,
      endsAt: Date.parse('2098-01-07T17:00Z') / 1000,
    }),
  )
  expect(await visible()).toBe(false)

  await page.locator('#promo-new').click()
  await row.getByRole('button').click()
  await expect(page.getByLabel('Mulai tayang')).toHaveValue('2098-01-01T00:00')
  await page.getByLabel('Mulai tayang').fill('2020-01-01T08:00')
  await save.click()
  await expect(row).toContainText('Tayang')
  expect(await visible()).toBe(true)
  await page.getByRole('switch').uncheck()
  await save.click()
  await expect(row).toContainText('Draf')
  expect(await visible()).toBe(false)
  await archive(page)
  await expect(row).toHaveCount(0)
})

test('mempertahankan isian ketika respons hilang atau versi promo berubah', async ({ page }) => {
  const title = 'Draf ' + randomUUID()
  await createForm(page, title)
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.locator('#promo-cancel').click()
  await expect(page.locator('#promo-title')).toHaveValue(title)

  let writes = 0
  let id = ''
  await page.route('**/api/promotions', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    const result = await route.fetch()
    expect(result.status()).toBe(201)
    id = (await result.json()).id
    await route.abort('failed')
  })
  await page.locator('#promo-save').click()
  await expect(page.locator('#promo-problem')).toContainText('Hasil belum diketahui')
  await expect(page.locator('#promo-save')).toBeDisabled()
  await page.locator('#promo-resolve').click()
  const edit = page.getByRole('button', { name: 'Ubah ' + title })
  await expect(edit).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await edit.click()
  expect(writes).toBe(1)
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  const change = await page.request.patch(admin + '/api/promotions/' + id, {
    headers: { Origin: admin, 'X-CSRF-Token': csrfToken },
    data: { version: 1, description: 'Versi baru' },
  })
  expect(change.status()).toBe(200)
  await page.locator('#promo-body').fill('Isian lokal')
  await page.locator('#promo-save').click()
  await expect(page.locator('#promo-problem')).toContainText('Promo berubah')
  await page.locator('#promo-resolve').click()
  await expect(page.locator('#promo-latest')).toContainText('Versi baru')
  await expect(page.locator('#promo-body')).toHaveValue('Isian lokal')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Muat versi terbaru' }).click()
  await expect(page.locator('#promo-body')).toHaveValue('Versi baru')
  await archive(page)
})

test('promo memakai foto galeri dan melindunginya sampai promo diarsipkan', async ({
  page,
  request,
}) => {
  const title = 'Teh untuk acara ' + randomUUID().slice(0, 8)
  await createForm(page, title)
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  const headers = { Origin: admin, 'X-CSRF-Token': csrfToken }
  const uploaded = await page.request.post(admin + '/api/media', {
    headers: { ...headers, 'Content-Type': 'image/jpeg' },
    data: await (await request.get('/brand/logo.jpg')).body(),
  })
  expect(uploaded.status()).toBe(201)
  const { id } = await uploaded.json()
  const photo = '/api/media/' + id
  const remove = () => page.request.delete(admin + photo, { headers, data: { version: 1 } })
  expect((await request.get(photo)).status()).toBe(404)
  await page.getByRole('button', { name: 'Pilih foto', exact: true }).click()
  await page
    .locator('[data-media-id="' + id + '"] button')
    .first()
    .click()
  await expect(page.locator('#promo-picture')).toHaveAttribute('src', photo)
  await page.locator('#promo-start').fill('2020-01-01T08:00')
  await page.locator('#promo-published').check()
  await page.getByRole('button', { name: 'Terbitkan promo' }).click()
  await expect(page.locator('.promo-row').filter({ hasText: title })).toContainText('Tayang')
  expect((await remove()).status()).toBe(409)
  await page.goto('/')
  const offer = page.locator('#promotions article').filter({ hasText: title })
  await expect(offer.locator('h2')).toHaveText(title)
  await expect(offer.locator('p')).toHaveText('Informasi <em>acara</em> akhir pekan.')
  await expect(offer.locator('em')).toHaveCount(0)
  await expect(offer.locator('img')).toHaveAttribute('src', photo)
  await offer.scrollIntoViewIfNeeded()
  await expect
    .poll(() =>
      offer
        .locator('img')
        .evaluate((img) => (img instanceof HTMLImageElement ? img.naturalWidth : 0)),
    )
    .toBeGreaterThan(0)
  await page.goto(admin + '/promo')
  await page.getByRole('button', { name: 'Ubah ' + title }).click()
  await archive(page)
  expect((await request.get(photo)).status()).toBe(404)
  expect((await remove()).status()).toBe(200)
})
