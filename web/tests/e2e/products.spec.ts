import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { admin, loginPage } from './admin'
import type { Product } from '../../src/modules/catalog/domain/product'

const path = admin + '/api/products'
const unique = () => 'Es Teh Sirsak ' + randomUUID().slice(0, 8)
const byName = (page: Page, name: string) =>
  page.getByRole('link', { name: 'Ubah ' + name, exact: true })

async function list(page: Page) {
  const { products } = (await (await page.request.get(path)).json()) as { products: Product[] }
  return products
}
async function mutation(page: Page, route: string, method: 'DELETE' | 'PATCH', data: object) {
  const { csrfToken } = await (await page.request.get(admin + '/api/session')).json()
  const response = await page.request.fetch(route, {
    method,
    headers: { Origin: admin, 'X-CSRF-Token': csrfToken },
    data,
  })
  expect(response.ok()).toBeTruthy()
}
async function removeFixture(page: Page, name: string) {
  const item = (await list(page)).find((p) => p.name === name)
  if (item) await mutation(page, path + '/' + item.id, 'DELETE', { version: item.version })
}

test('kelola rasa, foto, harga, status dan riwayat menu dari dasbor sampai halaman pemesanan', async ({
  page,
  request,
}, info) => {
  const name = unique()
  const visible = async () => {
    const { variants } = await (await request.get('/api/storefront')).json()
    return variants.filter((v: { productName: string }) => v.productName === name)
  }
  await loginPage(page, '/produk')
  await expect(byName(page, 'Es Teh Original')).toContainText('Rp3.000')
  await page.screenshot({ path: info.outputPath('produk.png'), fullPage: true })
  let photoId = ''
  try {
    await page.getByRole('link', { name: 'Tambah produk' }).click()
    await page.getByLabel('Nama produk').fill(name)
    await page.getByRole('switch', { name: 'Aktifkan harga di menu' }).check()
    await page.locator('#price-medium').fill('5.000')
    await page.locator('#product-save').click()
    await expect(page.locator('#volume-medium')).toHaveAttribute('aria-invalid', 'true')
    await page.locator('#volume-medium').fill('540')
    await page.getByRole('button', { name: 'Pilih foto' }).click()
    const upload = page.waitForResponse(
      (r) => r.url() === admin + '/api/media' && r.request().method() === 'POST',
    )
    await page.getByLabel('Berkas foto').setInputFiles({
      name: 'foto.jpg',
      mimeType: 'image/jpeg',
      buffer: await (await request.get('/brand/logo.jpg')).body(),
    })
    const image = await upload
    expect(image.status()).toBe(201)
    photoId = (await image.json()).id
    await expect(page.getByRole('button', { name: 'Ganti foto' })).toBeVisible()
    await page.getByRole('button', { name: 'Simpan draf' }).click()
    const row = byName(page, name)
    await expect(row).toContainText('Draf')
    expect(await visible()).toHaveLength(0)
    expect((await request.get('/api/media/' + photoId)).status()).toBe(404)
    await row.click()
    await expect(page.locator('#price-medium')).toHaveValue('5.000')
    await page.locator('#price-medium').fill('6500')
    await page.locator('#product-published').check()
    await page.getByRole('button', { name: 'Terbitkan produk' }).click()
    await expect(page.locator('#review-prices')).toContainText('Rp5.000')
    await expect(page.locator('#review-prices')).toContainText('Rp6.500')
    await page.locator('#review-cancel').click()
    expect(await visible()).toHaveLength(0)
    await page.locator('#product-save').click()
    await page.locator('#review-confirm').click()
    await expect(row).toContainText('Aktif')
    expect(await visible()).toMatchObject([{ unitPriceIdr: 6500, volumeMl: 540, photoId }])
    await page.goto('/')
    await page.locator('#dots').getByRole('button', { name, exact: true }).click()
    await expect(page.locator('#flavorName')).toHaveText(name)
    await expect(page.locator('#product-photo')).toBeVisible()
    await expect(page.locator('#price')).toContainText('6.500')
    await page.locator('#order').click()
    await expect(page.locator('#variant option:checked')).toContainText('540 ml · Rp6.500')
    await expect(page.locator('#cup')).toHaveAttribute('src', '/api/media/' + photoId)

    await page.goto(admin + '/produk')
    await row.click()
    await expect(page.locator('#product-priced')).toBeChecked()
    await page.locator('#product-priced').uncheck()
    await expect(page.locator('#price-state')).toHaveText('Harga belum aktif')
    await page.locator('#product-save').click()
    await page.locator('#review-confirm').click()
    await expect(row).toContainText('Belum aktif')
    expect(await visible()).toMatchObject([{ size: 'pending', unitPriceIdr: null }])
    await row.click()
    await expect(page.locator('#price-medium')).toHaveValue('6.500')
    await page.locator('#product-priced').check()
    await page.locator('#product-published').uncheck()
    await page.getByRole('button', { name: 'Lepas foto' }).click()
    await page.locator('#product-save').click()
    await page.locator('#review-confirm').click()
    await expect(row).toContainText('Draf')
    expect(await visible()).toHaveLength(0)
    await row.click()
    await page.locator('#product-archive').click()
    await page.locator('#review-confirm').click()
    await expect(page.locator('#product-feedback')).toContainText('diarsipkan')
    await expect(row).toHaveCount(0)
  } finally {
    await removeFixture(page, name)
    if (photoId) await mutation(page, admin + '/api/media/' + photoId, 'DELETE', { version: 1 })
  }
})

test('melindungi draf, mengenali alamat yang dipakai dan tidak menimpa perubahan perangkat lain', async ({
  page,
}) => {
  const name = unique()
  await loginPage(page, '/produk')
  try {
    await page.locator('#product-add').click()
    await page.locator('#product-name').fill(name)
    await page.locator('#advanced-product summary').click()
    await page.locator('#product-slug').fill('original')
    await page.locator('#product-save').click()
    await expect(page.locator('#product-error')).toContainText('sudah digunakan')
    await page.locator('#product-slug').fill(name.toLowerCase().replaceAll(' ', '-'))
    await page.locator('#product-save').click()
    await byName(page, name).click()
    await page.locator('#product-name').fill(name + ' revisi')
    page.once('dialog', (dialog) => dialog.dismiss())
    await page.locator('#logout').click()
    await expect(page.locator('#product-name')).toHaveValue(name + ' revisi')
    const current = (await list(page)).find((p) => p.name === name)!
    await mutation(page, path + '/' + current.id, 'PATCH', {
      version: current.version,
      displayOrder: 731,
    })
    await page.locator('#product-save').click()
    await expect(page.locator('#product-error')).toContainText('perangkat lain')
    await expect(page.locator('#product-latest')).toContainText('731')
    await expect(page.locator('#product-name')).toHaveValue(name + ' revisi')
    await expect(page.locator('#product-save')).toBeDisabled()
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('#product-reload').click()
    await expect(page.locator('#product-name')).toHaveValue(name)
    await expect(page.locator('#product-order')).toHaveValue('731')
  } finally {
    await removeFixture(page, name)
  }
})

test('jika respons simpan hilang, tidak ada pengiriman ulang otomatis', async ({ page }) => {
  const name = unique()
  await loginPage(page, '/produk')
  let attempts = 0
  try {
    await page.locator('#product-add').click()
    await page.locator('#product-name').fill(name)
    await page.route(path, async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      attempts++
      expect((await route.fetch()).status()).toBe(201)
      await route.abort('failed')
    })
    await page.locator('#product-save').click()
    await expect(page.locator('#product-error')).toContainText('belum diketahui')
    await expect(page.locator('#product-name')).toHaveValue(name)
    expect((await list(page)).filter((p) => p.name === name)).toHaveLength(1)
    expect(attempts).toBe(1)
  } finally {
    await removeFixture(page, name)
  }
})
