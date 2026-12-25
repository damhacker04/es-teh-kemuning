import { expect, test, type Locator } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

async function loaded(image: Locator, path: string) {
  await expect
    .poll(() =>
      image.evaluate((img: HTMLImageElement) =>
        img.complete && img.naturalWidth > 0 ? new URL(img.currentSrc).pathname : '',
      ),
    )
    .toBe(path)
}

test('delapan rasa menampilkan ilustrasi masing-masing tanpa WebGL di Beranda dan formulir', async ({
  page,
}) => {
  const requested = new Set<string>()
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/brand/tea-')) requested.add(path)
  })
  await page.goto('/')
  const tea = page.locator('#tea')
  await loaded(tea, '/brand/tea-original.webp')
  expect([...requested]).toEqual(['/brand/tea-original.webp'])
  await expect(page.locator('#model')).toBeHidden()
  const dots = page.locator('#dots button')
  await expect(dots).toHaveCount(8)
  const flavors = new Set<string>()
  for (let i = 0; i < 8; i++) {
    await dots.nth(i).click()
    const slug = (await page.locator('#art').getAttribute('data-flavor'))!
    flavors.add(slug)
    await loaded(tea, '/brand/tea-' + slug + '.webp')
    await expect(page.locator('.cup-art b')).toBeHidden()
  }
  expect(flavors.size).toBe(8)
  await page.locator('#order').click()
  for (const slug of flavors) {
    await page.locator('#flavor').selectOption(slug)
    await loaded(page.locator('#cup'), '/brand/tea-' + slug + '.webp')
    await expect(page.locator('#selected-picture :is(b, .lemon):visible')).toHaveCount(0)
  }
  const last = await page.locator('#flavor').inputValue()
  await page.locator('#add-drink').click()
  await loaded(page.locator('#cart .order-cup img'), '/brand/tea-' + last + '.webp')
})

test('SVG dan label muncul saat WebP gagal, rasa berikutnya kembali memakai WebP', async ({
  page,
}) => {
  await page.route('**/brand/tea-hijau-kampul.webp', (route) => route.fulfill({ status: 404 }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Es Teh Hijau Kampul' }).click()
  await loaded(page.locator('#tea'), '/brand/hijau.svg')
  await expect(page.locator('.cup-art b')).toBeVisible()
  await page.locator('#order').click()
  await loaded(page.locator('#cup'), '/brand/hijau.svg')
  await expect(page.locator('#selected-picture b')).toBeVisible()
  await expect(page.locator('#selected-picture .lemon')).toBeVisible()
  await page.locator('#flavor').selectOption('original')
  await loaded(page.locator('#cup'), '/brand/tea-original.webp')
  await expect(page.locator('#selected-picture b')).toBeHidden()
})
