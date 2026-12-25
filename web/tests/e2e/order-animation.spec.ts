import { expect, test } from '@playwright/test'
import type { Storefront } from '../../src/ui/storefront/catalog'

test('ganti rasa cepat hanya menyisakan satu gambar aktif dan pesanan mengikuti pilihan terakhir', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/pesan?rasa=original')
  const choices = page.locator('#flavor-options')
  await expect(choices.locator('[data-slug=hijau]')).toBeVisible()
  const during = await choices.evaluate((group) => {
    for (const slug of ['hijau', 'original', 'hijau'])
      group.querySelector<HTMLButtonElement>('[data-slug=' + slug + ']')!.click()
    const preview = document.getElementById('selected-picture')!
    const animations = preview.getAnimations({ subtree: true })
    animations.forEach((animation) => animation.pause())
    return {
      active: preview.querySelectorAll('#cup').length,
      retiring: preview.querySelectorAll('[data-exiting][aria-hidden=true]').length,
      durations: animations.map((animation) => animation.effect!.getTiming().duration).sort(),
    }
  })
  expect(during).toEqual({ active: 1, retiring: 1, durations: [240, 520] })
  await expect(page.locator('#flavor')).toHaveValue('hijau')
  await expect(page.locator('#product-title')).toHaveText('Es Teh Hijau')
  await expect(page.locator('#variant')).toHaveValue('hijau-medium')
  await expect(page).toHaveURL(/\/pesan\?rasa=hijau$/)
  const added = await page.locator('#add-drink').evaluate((button: HTMLButtonElement) => {
    button.click()
    return ['#feedback', '#cart-count span', '#subtotal span', '.cart-updated'].map(
      (selector) => document.querySelector(selector)!.getAnimations().length > 0,
    )
  })
  expect(added).toEqual([true, true, true, true])
  await expect(page.locator('#cart')).toContainText('Es Teh Hijau')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const picture = page.locator('#selected-picture')
  await expect(picture.locator('.order-cup')).toHaveCount(1)
  await expect(page.locator('#cup')).toHaveAttribute('src', '/brand/hijau.svg')
  await choices.locator('[data-slug=original]').click()
  await expect(page.locator('#cup')).toHaveAttribute('src', '/brand/original.svg')
  await expect
    .poll(() =>
      page.locator('#entry').evaluate((node) => node.getAnimations({ subtree: true }).length),
    )
    .toBe(0)
  await expect(page.locator('#cart-count')).toHaveText('1')
})

test('foto lambat tidak mengganti rasa baru dan ilustrasi dapat dipakai saat animasi tidak didukung', async ({
  page,
}) => {
  const store: Storefront = await (await page.request.get('/api/storefront')).json()
  for (const variant of store.variants)
    if (variant.slug === 'hijau') variant.photoId = 'foto-tertunda'
  await page.route('**/api/storefront', (r) => r.fulfill({ json: store }))
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'animate', { value: undefined })
  })
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  const image = await page.request.get('/brand/logo.jpg')
  await page.route('**/api/media/foto-tertunda', async (route) => {
    await delayed
    await route.fulfill({ response: image })
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/pesan?rasa=original')
  const request = page.waitForRequest('**/api/media/foto-tertunda')
  await page.locator('#flavor').selectOption('hijau')
  await request
  await expect(page.locator('#cup')).toHaveAttribute('src', '/brand/hijau.svg')
  await page.locator('#flavor').selectOption('original')
  const response = page.waitForResponse('**/api/media/foto-tertunda')
  release()
  await (await response).finished()
  await expect(page.locator('#selected-picture .order-cup')).toHaveCount(1)
  await expect(page.locator('#cup')).toHaveAttribute('src', '/brand/original.svg')
  await page.locator('#add-drink').click()
  await expect(page.locator('#cart')).toContainText('Es Teh Original')
  await page.locator('#flavor').selectOption('hijau')
  await expect(page.locator('#cup')).toHaveAttribute('src', '/api/media/foto-tertunda')
  await expect(page.locator('#art-caption')).toBeHidden()
})
