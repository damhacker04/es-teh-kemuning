import { expect, test, type Page } from '@playwright/test'
import type { Storefront } from '../../src/ui/storefront/catalog'
import { admin, loginPage } from './admin'

function expectSources(policy: string | undefined, orderPage: boolean) {
  const widget = 'https://challenges.cloudflare.com'
  const directives = (policy ?? '').split(';').map((line) => line.trim().split(/\s+/))
  const sources = (name: string) => directives.filter(([directive]) => directive === name)
  expect(sources('frame-ancestors')).toEqual([['frame-ancestors', "'none'"]])
  expect(sources('script-src')).toEqual([
    orderPage ? ['script-src', "'self'", widget] : ['script-src', "'self'"],
  ])
  expect(sources('frame-src')).toEqual([['frame-src', orderPage ? widget : "'none'"]])
}

test('header halaman yang disajikan Worker mengikuti fungsi dan host masing-masing', async ({
  page,
}) => {
  for (const path of ['/', '/ketentuan', '/pesan?rasa=leci', admin + '/login']) {
    const res = await page.goto(path)
    expect(res?.status()).toBe(200)
    const headers = res!.headers()
    const local = path.startsWith(admin)
    expect(headers['referrer-policy']).toBe(local ? 'same-origin' : 'no-referrer')
    expect(headers['x-frame-options']).toBe('DENY')
    expect(headers['x-content-type-options']).toBe('nosniff')
    expectSources(headers['content-security-policy'], path.startsWith('/pesan'))
    if (local) {
      expect(headers['cache-control']).toContain('no-store')
      expect(headers['x-robots-tag']).toContain('noindex')
    }
  }
  await loginPage(page, '/laporan')
  const response = await page.reload()
  expect(response?.status()).toBe(200)
  const headers = response!.headers()
  expect(headers['cache-control']).toContain('no-store')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expectSources(headers['content-security-policy'], false)
  await expect(page.locator('#results')).toContainText('Kas bersih')
})

// Laporkan hanya jumlah entri. Nilai penyimpanan privat tidak masuk ke log tes.
async function expectNoStoredData(page: Page) {
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
}

test('nama rasa dan promo tampil sebagai teks dari beranda sampai tinjauan', async ({ page }) => {
  const menu: Storefront = await (await page.request.get('/api/storefront')).json()
  const drink = 'Es Teh <em>Pagi</em> & Sore'
  const title = 'Paket <b>berdua</b>'
  const description = 'Pesan <em>dua cup</em> untuk dibawa pulang.'
  menu.promotions = [{ title, description, photoId: null }]
  for (const variant of menu.variants) {
    if (variant.slug === 'original') variant.productName = drink
  }
  await page.route('**/api/storefront', (route) => route.fulfill({ json: menu }))
  await page.goto('/')
  await expect(page.locator('#flavorName')).toHaveText(drink)
  await expect(page.locator('#promotions h2')).toHaveText(title)
  await expect(page.locator('#promotions p')).toHaveText(description)
  await expect(page.locator('#flavorName em, #promotions em, #promotions b')).toHaveCount(0)

  await page.locator('#order').click()
  await expect(page.locator('#product-title')).toHaveText(drink)
  await page.locator('#add-drink').click()
  await expect(page.locator('#cart')).toContainText(drink)
  await page.locator('#date').fill('2099-06-23')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#review-items h3')).toHaveText(drink)
  await expect(page.locator('#product-title em, #cart em, #review-items em')).toHaveCount(0)
})

test('catatan hanya tampil di rincian dan keluar dari tab laporan membersihkan tab pesanan', async ({
  page,
  context,
}) => {
  const notes = 'Uji pesanan <em>es terpisah</em> untuk rapat.'
  await page.goto('/pesan?rasa=original')
  await page.locator('#add-drink').click()
  await page.locator('#notes').fill(notes)
  await page.locator('#date').fill('2099-06-24')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#review-details')).toContainText(notes)
  const draft = await page.evaluate(() => {
    const cart = JSON.parse(sessionStorage.getItem('dapoer.cart.v1') ?? '{}')
    return {
      counts: [localStorage.length, sessionStorage.length],
      fields: Object.keys(cart).sort(),
      item: Object.keys(cart.items?.[0] ?? {}).sort(),
    }
  })
  expect(draft).toEqual({
    counts: [0, 1],
    fields: ['catalogVersion', 'delivery', 'items', 'neededOn', 'policyVersion', 'purpose'],
    item: ['qty', 'variantId'],
  })
  await page.locator('#save').click()
  const code = page.locator('#reference')
  await expect(code).toHaveText(/^D17-[A-Z0-9]{6}$/)
  const reference = await code.innerText()
  await expect(page.locator('#success')).not.toContainText(notes)
  await expectNoStoredData(page)

  await loginPage(page, '/pesanan')
  await page.locator('#reference').fill(reference)
  await page.locator('#lookup').getByRole('button', { name: 'Cari', exact: true }).click()
  await expect(page.locator('#orders > div')).toHaveCount(1)
  const row = page.locator('#orders a').filter({ hasText: reference })
  await expect(row).toBeVisible()
  await expect(page.locator('#orders')).not.toContainText(notes)
  await row.click()
  await expect(page.locator('#order-detail .order-notes p')).toHaveText(notes)
  await expect(page.locator('#order-detail .order-notes em')).toHaveCount(0)
  await expectNoStoredData(page)

  const report = await context.newPage()
  await report.goto(admin + '/laporan')
  await expect(report.locator('#results')).toContainText('Kas bersih')
  await expectNoStoredData(report)
  await report.locator('#logout').click()
  await expect(report).toHaveURL(admin + '/login')
  await expect(page.locator('#sign-in')).toBeVisible()
  await expect(page.locator('#admin-shell')).toBeEmpty()
  await expect(page.locator('body')).not.toContainText(notes)
  await expectNoStoredData(page)
  await report.close()
})
