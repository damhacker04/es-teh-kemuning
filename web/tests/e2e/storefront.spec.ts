import { expect, test } from '@playwright/test'
import type { Storefront } from '../../src/ui/storefront/catalog'

test('pemilih rasa berputar lewat keyboard, tombol dan geser dengan atau tanpa animasi', async ({
  page,
}, info) => {
  await page.goto('/')
  const motion = page.locator('#motion')
  const order = page.locator('#order')
  await expect(page.locator('#dots button')).toHaveCount(8)
  if (info.project.name === 'desktop') {
    await motion.click()
    await expect(motion).toHaveAttribute('aria-pressed', 'true')
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  await expect(motion).toBeDisabled()
  await page.locator('#prev').press('ArrowLeft')
  await expect(order).toHaveAttribute('href', '/pesan?rasa=blackcurrant')
  await page.locator('#next').press('ArrowRight')
  await expect(order).toHaveAttribute('href', '/pesan?rasa=original')

  const cup = page.locator('#art')
  await cup.scrollIntoViewIfNeeded()
  const box = await cup.boundingBox()
  if (!box) throw new Error('Area geser rasa tidak terlihat')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x + 40, y)
  await page.mouse.down()
  await page.mouse.move(x - 40, y, { steps: 5 })
  await page.mouse.up()
  await expect(order).toHaveAttribute('href', '/pesan?rasa=hijau')
  const leci = page.locator('#dots').getByRole('button', { name: 'Es Teh Leci' })
  await leci.click()
  await expect(leci).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#dots [aria-pressed=true]')).toHaveCount(1)
  await order.click()
  await expect(page.locator('#flavor')).toHaveValue('leci')
  await expect(page.locator('#variant')).toHaveValue('leci-pending')
})

test('404 menyediakan jalan kembali ke menu, ketentuan dan pemesanan', async ({ page }, info) => {
  const response = await page.goto('/halaman-lama/sudah-pindah')
  expect(response?.status()).toBe(404)
  await page.locator('main a[href="/"]').click()
  await expect(page.locator('#order')).toBeVisible()
  const nav = page.locator(info.project.name === 'hp' ? 'footer nav' : 'header nav')
  await nav.locator('a[href="/ketentuan"]').click()
  await expect(page.locator('.terms-nav a:visible')).toHaveCount(6)
  await expect(page.locator('main details')).toHaveCount(12)
  await expect(page.locator('#terms-hours')).toContainText('08.00–17.30 WIB')
  await expect(page.locator('#terms-cutoff')).toContainText('Pukul 15.00 WIB')
  await page.locator('.terms-nav a[href="#topik-1"]').click()
  await expect(page).toHaveURL(/ketentuan#topik-1$/)
  const schedule = page.locator('details').filter({ has: page.locator('#answer-1-1') })
  await expect(schedule.locator('.pending-badge')).toBeVisible()
  await expect(schedule.locator('#answer-1-1')).toBeVisible()
  await schedule.locator('summary').click()
  await expect(schedule.locator('#answer-1-1')).toBeHidden()
  await schedule.locator('summary').press('Enter')
  await expect(schedule.locator('#answer-1-1')).toBeVisible()
  await page.locator('.terms-cta a[href="/pesan"]').click()
  await expect(page.locator('#entry')).toBeVisible()
  await page.locator('footer nav a[href="/"]').click()
  await expect(page.locator('#order')).toBeVisible()
})

test('rasa dari katalog panjang tetap bisa dipilih tanpa WebGL dan dibuka dari ajakan bawah', async ({
  page,
}) => {
  const data: Storefront = await (await page.request.get('/api/storefront')).json()
  const custom = 'Teh ' + 'A'.repeat(96)
  data.variants.push(
    ...Array.from({ length: 15 }, (_, i) => ({
      ...data.variants[0]!,
      productId: 'uji-' + i,
      productName: custom,
      slug: 'pilihan-' + i,
      id: 'uji-kecil-' + i,
      unitPriceIdr: 100_000_000,
    })),
  )
  await page.route('**/api/storefront', (r) => r.fulfill({ json: data }))
  await page.addInitScript(() =>
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined }),
  )
  await page.goto('/')
  await page.locator('#prev').click()
  await expect(page.locator('#flavorName')).toHaveText(custom)
  await expect(page.locator('#model')).toBeHidden()
  await expect(page.locator('#tea')).toBeVisible()
  await expect(page.locator('#dots button').last()).toBeInViewport()
  await page.locator('.moments a[data-order]').click()
  await expect(page.locator('#flavor')).toHaveValue('pilihan-14')
  await page.locator('#qty').fill('9999')
  await page.locator('#add-drink').click()
  await expect(page.locator('#subtotal')).toHaveText('Rp999.900.000.000')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
})

test.describe('tanpa JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('panduan tetap terbaca dan kontak tanpa nomor tidak membuat tautan palsu', async ({
    page,
  }) => {
    await page.goto('/ketentuan')
    await expect(page.locator('#answer-0-0')).toBeVisible()
    await page.locator('.terms-cta a[href="/pesan"]').click()
    await expect(page.locator('#entry')).toBeHidden()
    await page.locator('noscript a[href="/kontak"]').click()
    await expect(page.locator('body')).toContainText('Nomor WhatsApp toko belum tersedia')
    await expect(page.locator('a[href^="https://wa.me/"]')).toHaveCount(0)
  })
})

test('FAQ pulih sesudah gangguan dan memakai aturan serta informasi terbit dari toko', async ({
  page,
}) => {
  const data: Storefront = await (await page.request.get('/api/storefront')).json()
  data.orderCutoff = '13:20'
  data.policies = { ...data.policies, minimumMedium: 37, leadDays51To200: 3, depositPercent: 40 }
  const answer = 'Bawa <strong>kode</strong> permintaanmu.'
  data.faq = [{ question: 'Apa yang perlu dibawa?', answer, pending: true }]
  let online = false
  await page.route('**/api/storefront', (route) =>
    route.fulfill(online ? { json: data } : { status: 503, json: {} }),
  )
  await page.goto('/ketentuan')
  await expect(page.locator('#terms-fallback')).toBeVisible()
  await expect(page.locator('main details')).toHaveCount(12)
  online = true
  await page.locator('#retry-terms').click()
  await expect(page.locator('#terms-cutoff')).toContainText('13.20 WIB')
  await expect(page.locator('#terms-fallback')).toBeHidden()
  await expect(page.locator('#answer-0-1')).toContainText('37 cup Medium')
  await expect(page.locator('#answer-2-0')).toContainText('37 cup Medium')
  await expect(page.locator('#answer-3-0')).toContainText('40%')
  const schedule = page.locator('details').filter({ has: page.locator('#answer-1-1') })
  await expect(schedule).toContainText('H-3')
  await expect(schedule.locator('.pending-badge')).toHaveCount(0)
  await page.locator('.terms-nav a[href="#additional-faq"]').click()
  const extra = page.locator('#additional-faq details')
  await expect(extra.locator('summary')).toHaveText(data.faq[0]!.question)
  await expect(extra.locator('p')).toHaveText(answer)
  await expect(extra.locator('.pending-badge')).toBeVisible()
  await expect(extra.locator('p strong')).toHaveCount(0)
})
