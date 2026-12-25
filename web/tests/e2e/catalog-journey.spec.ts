import { randomUUID } from 'node:crypto'
import { expect, test as base, type Page } from '@playwright/test'
import type { ProductInput } from '../../src/contracts/management'
import type { Storefront } from '../../src/ui/storefront/catalog'
import { admin, loginApi } from './admin'

interface TestProduct {
  name: string
  slug: string
  update: (changes: Partial<ProductInput>) => Promise<void>
  archive: () => Promise<void>
}

const medium = (volumeMl: number, unitPriceIdr: number) =>
  ({ size: 'medium', volumeMl, unitPriceIdr }) as const

// Sesi pemilik di request terpisah dari browser pelanggan. Jangan mengubah rasa bawaan.
const test = base.extend<{ product: TestProduct }>({
  product: async ({ request }, use) => {
    await loginApi(request)
    const { csrfToken } = await (await request.get(admin + '/api/session')).json()
    const headers = { Origin: admin, 'X-CSRF-Token': csrfToken }
    const slug = 'markisa-' + randomUUID()
    const name = 'Es Teh Markisa ' + slug.slice(-6)
    const path = admin + '/api/products'
    const created = await request.post(path, {
      headers,
      data: {
        name,
        slug,
        published: true,
        displayOrder: 900,
        photoId: null,
        variants: [medium(540, 6000)],
      } satisfies ProductInput,
    })
    expect(created.status()).toBe(201)
    const result = await created.json()
    const url = path + '/' + result.id
    let version = result.version
    let archived = false
    const update = async (changes: Partial<ProductInput>) => {
      const response = await request.patch(url, { headers, data: { ...changes, version } })
      expect(response.status()).toBe(200)
      version = (await response.json()).version
    }
    const archive = async () => {
      const response = await request.delete(url, { headers, data: { version } })
      expect(response.status()).toBe(200)
      archived = true
    }
    try {
      await use({ name, slug, update, archive })
    } finally {
      if (!archived) await archive()
    }
  },
})

async function save(page: Page, status: number) {
  const pending = page.waitForResponse('**/api/orders?summary=1')
  await page.locator('#save').click()
  const response = await pending
  expect(response.status()).toBe(status)
  return response
}

test('pelanggan menyetujui revisi harga dan ukuran, rincian tetap utuh setelah produk diarsipkan', async ({
  page,
  request,
  product,
}) => {
  const date = '2099-12-28'
  const orders = admin + '/api/orders'
  const total = async () => {
    const list = await request.get(orders, { params: { date } })
    expect(list.status()).toBe(200)
    return (await list.json()).total as number
  }
  const before = await total()
  await page.goto('/pesan?rasa=' + product.slug)
  await expect(page.locator('#product-title')).toHaveText(product.name)
  const variantId = await page.locator('#variant').inputValue()
  await page.locator('#qty').fill('3')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill(date)
  await page.locator('#notes').fill('Es terpisah')
  const review = page.getByRole('button', { name: 'Periksa pesanan' })
  await review.click()
  await expect(page.locator('#review-total')).toHaveText('Rp18.000')

  await product.update({ variants: [medium(590, 7500)] })
  const conflict = await save(page, 409)
  expect(await conflict.json()).toMatchObject({ code: 'catalogChanged' })
  await expect(page.locator('#invalid')).toContainText('540 ml · Rp6.000')
  await expect(page.locator('#invalid')).toContainText('590 ml · Rp7.500')
  await expect(page.locator('#cart input')).toHaveValue('3')
  await expect(page.locator('#date')).toHaveValue(date)
  await expect(page.locator('#notes')).toHaveValue('Es terpisah')
  await expect(page.locator('#save')).toBeHidden()
  expect(await total()).toBe(before)

  await review.click()
  await expect(page.locator('#review-total')).toHaveText('Rp22.500')
  const saved = await save(page, 201)
  const { reference, summary } = await saved.json()
  expect(summary).toMatchObject({ totalCups: 3, subtotalIdr: 22500 })
  await expect(page.locator('#reference')).toHaveText(reference)
  await expect(page.locator('#saved-total')).toContainText('Rp22.500')
  expect(await total()).toBe(before + 1)

  await product.update({ name: product.name + ' baru', variants: [medium(620, 9000)] })
  await product.archive()
  const menu: Storefront = await (await page.request.get('/api/storefront')).json()
  expect(menu.variants.some((v) => v.slug === product.slug)).toBe(false)
  const query = await request.get(orders, { params: { reference } })
  const { orders: matches } = await query.json()
  expect(matches).toMatchObject([{ reference, estimatedIdr: 22500 }])
  const id = matches[0].id
  const detail = await request.get(orders + '/' + id)
  expect(await detail.json()).toMatchObject({
    reference,
    source: 'web',
    status: 'requested',
    neededOn: date,
    notes: 'Es terpisah',
    catalogVersion: saved.request().postDataJSON().catalogVersion,
    items: [{ variantId, productName: product.name, qty: 3, ...medium(590, 7500) }],
  })
  await loginApi(page.request)
  await page.goto(admin + '/pesanan#detail/' + id)
  await expect(page.locator('#order-detail')).toContainText(product.name)
  await page.locator('#open-confirm').click()
  await expect(page.locator('#confirm-total')).toContainText('22.500')
})

test('rasa yang ditarik saat peninjauan harus dihapus tanpa menghilangkan minuman lain', async ({
  page,
  product,
}) => {
  await page.goto('/pesan?rasa=original')
  await expect(page.locator('#variant')).toHaveValue('original-medium')
  await page.locator('#qty').fill('2')
  await page.locator('#add-drink').click()
  await page.locator('#flavor').selectOption(product.slug)
  await page.locator('#qty').fill('1')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-12-29')
  const review = page.getByRole('button', { name: 'Periksa pesanan' })
  await review.click()
  await expect(page.locator('#review-total')).toHaveText('Rp16.000')
  await product.update({ published: false })
  await save(page, 409)
  await expect(page.locator('#invalid')).toContainText('Sekarang · tidak tersedia')
  await expect(page.locator('#add-drink')).toBeDisabled()
  await review.click()
  await expect(page.locator('#invalid')).toContainText('Varian tidak tersedia')
  await expect(page.locator('#review')).toBeHidden()
  await page.getByRole('button', { name: 'Hapus Pilihan sudah tidak tersedia' }).click()
  await expect(page.locator('#cart input')).toHaveValue('2')
  await review.click()
  await expect(page.locator('#review-items h3')).toHaveText('Es Teh Original')
  await expect(page.locator('#review-total')).toHaveText('Rp10.000')
})
