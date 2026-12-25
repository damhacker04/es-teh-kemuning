import { expect, test } from '@playwright/test'
import { defaultPolicies, type Variant } from '../../src/modules/orders/domain/types'
import type { Storefront } from '../../src/ui/storefront/catalog'

// Simulasi respons publik per halaman. Tidak ada mutasi katalog atau pesanan di D1.
const cocoa: Variant = {
  id: 'uji-cokelat-m',
  productId: 'uji-cokelat',
  slug: 'cokelat',
  productName: 'Teh Cokelat',
  size: 'medium',
  volumeMl: 540,
  unitPriceIdr: 5000,
  photoId: 'foto-uji',
}
const rose: Variant = {
  id: 'uji-mawar-p',
  productId: 'uji-mawar',
  slug: 'mawar',
  productName: 'Teh Mawar',
  size: 'pending',
  volumeMl: null,
  unitPriceIdr: null,
  photoId: 'foto-hilang',
}
function menu(variants: Variant[]): Storefront {
  return {
    variants,
    catalogVersion: 1,
    policyVersion: 1,
    policies: defaultPolicies,
    name: 'Toko uji',
    whatsappNumber: null,
    opensAt: '08:00',
    closesAt: '17:30',
    orderCutoff: '15:00',
    location: null,
    faq: [],
    promotions: [],
    turnstileSiteKey: null,
  }
}

test('menu kosong dan gagal dimuat tidak menawarkan rasa lama', async ({ page }) => {
  let online = true
  await page.route('**/api/storefront', (route) =>
    route.fulfill({ status: online ? 200 : 503, json: online ? menu([]) : {} }),
  )
  const response = await page.goto('/')
  expect(await response?.text()).not.toContain('Es Teh Original')
  await expect(page.locator('#flavorName')).toHaveText('Menu belum tersedia')
  await expect(page.locator('#dots button')).toHaveCount(0)
  await expect(page.locator('#order')).toBeHidden()
  await expect(page.locator('#promotions')).toBeHidden()
  await page.goto('/pesan?rasa=original')
  await expect(page.locator('#loading')).toContainText('Belum ada minuman')
  await expect(page.locator('#entry')).toBeHidden()
  online = false
  await page.goto('/')
  await expect(page.locator('#flavorName')).toContainText('belum bisa dimuat')
  await expect(page.locator('#reload-menu')).toBeVisible()
})

test('pemilih mengikuti urutan terbit, foto, harga dan tautan yang sudah tidak aktif', async ({
  page,
}) => {
  const data = menu([
    cocoa,
    { ...cocoa, id: 'uji-cokelat-b', size: 'besar', volumeMl: 660, unitPriceIdr: 8000 },
    rose,
  ])
  await page.route('**/api/storefront', (route) => route.fulfill({ json: data }))
  await page.route('**/api/media/foto-uji', async (route) => {
    await route.fulfill({ response: await page.request.get('/brand/logo.jpg') })
  })
  await page.route('**/api/media/foto-hilang', (route) => route.fulfill({ status: 404 }))
  await page.goto('/')
  await expect(page.locator('#dots button')).toHaveCount(2)
  await expect(page.locator('#flavorName')).toHaveText('Teh Cokelat')
  await expect(page.locator('#price')).toContainText('5.000')
  await expect(page.locator('#product-photo')).toBeVisible()
  await page.locator('#next').click()
  await expect(page.locator('#price')).toContainText('menunggu konfirmasi')
  await expect(page.locator('#product-photo')).toBeHidden()
  await page.locator('#order').click()
  await expect(page.locator('#flavor')).toHaveValue('mawar')
  await expect(page.locator('#cup')).toHaveAttribute('src', '/brand/original.svg')
  await expect(page.locator('#variant option:checked')).toContainText('Harga belum tersedia')
  await page.goto('/pesan?rasa=lama')
  await expect(page.locator('#feedback')).toContainText('tidak tersedia')
  await expect(page.locator('#add-drink')).toBeDisabled()
  await page.locator('#flavor').selectOption('cokelat')
  await expect(page.locator('#add-drink')).toBeEnabled()
  await expect(page.locator('#cup')).toHaveAttribute('src', '/api/media/foto-uji')
  await expect(page.locator('#variant option')).toHaveCount(2)
  await expect(page.locator('#variant option').last()).toContainText('660 ml · Rp8.000')
})

test('revisi ukuran dan harga harus ditinjau ulang dengan jumlah lama', async ({ page }) => {
  let current = menu([{ ...cocoa, photoId: undefined }])
  await page.route('**/api/storefront', (route) => route.fulfill({ json: current }))
  await page.route('**/api/orders*', (route) =>
    route.fulfill({ status: 409, json: { error: 'Katalog berubah' } }),
  )
  await page.goto('/pesan')
  await page.locator('#qty').fill('3')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-05-15')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#summary')).toContainText('15.000')
  current = {
    ...menu([{ ...cocoa, photoId: undefined, volumeMl: 590, unitPriceIdr: 6000 }]),
    catalogVersion: 2,
  }
  await page.locator('#save').click()
  await expect(page.locator('#invalid')).toContainText('540 ml · Rp5.000')
  await expect(page.locator('#invalid')).toContainText('590 ml · Rp6.000')
  await expect(page.locator('#cart input')).toHaveValue('3')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#summary')).toContainText('18.000')
})
