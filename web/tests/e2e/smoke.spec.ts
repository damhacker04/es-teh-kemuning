import { expect, test } from '@playwright/test'

import { admin, loginApi, loginPage } from './admin'
test('katalog, keranjang, penyimpanan dan antrean admin', async ({ page }, info) => {
  const failures: string[] = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('Content Security Policy'))
      failures.push(m.text())
  })
  await page.goto('/')
  await expect(page.locator('#dots button')).toHaveCount(8)
  await page.locator('#next').click()
  await expect(page.locator('#order')).toHaveAttribute('href', '/pesan?rasa=hijau')
  await page.screenshot({ path: info.outputPath('beranda.png') })
  await page.locator('#order').click()
  await expect(page.locator('#variant')).toHaveValue('hijau-medium')
  await page.locator('#qty').fill('50')
  await page.getByRole('button', { name: 'Tambah ke pesanan' }).click()
  await page.locator('input[name=purpose][value=acara]').check()
  await page.locator('#date').fill('2099-01-03')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#summary')).toContainText('250.000')
  await page.locator('#save').click()
  const code = page.locator('#reference')
  await expect(code).toHaveText(/^D17-[A-Z0-9]{6}$/)
  // Nomor toko belum diisi pada basis data pengujian.
  await expect(page.locator('#whatsapp')).toBeHidden()
  await expect(page.locator('#copy')).toBeVisible()
  const ref = await code.innerText()
  await loginPage(page)
  await expect(page.locator('#orders')).toContainText(ref)
  await page.screenshot({ path: info.outputPath('admin.png') })
  const navigation = page.getByRole('navigation', { name: 'Pengelolaan toko' })
  await navigation.getByRole('link', { name: 'Pesanan', exact: true }).click()
  await expect(page).toHaveURL(admin + '/pesanan')
  await page.getByLabel('Kode permintaan').fill(ref.toLowerCase())
  await page.getByRole('button', { name: 'Cari' }).click()
  await expect(page.locator('#orders > div')).toHaveCount(1)
  await expect(page.locator('#orders')).toContainText(ref)
  if (info.project.name === 'hp') await navigation.getByText('Lainnya').click()
  await navigation.getByRole('link', { name: 'Pembayaran' }).click()
  await expect(page.locator('#results')).toContainText('Kas bersih')
  await navigation.getByRole('link', { name: 'Laporan' }).click()
  await expect(page.locator('#results')).toContainText('Nilai pesanan selesai')
  expect(failures).toEqual([])
})

test('halaman pelanggan dan admin tidak meluber', async ({ page }) => {
  await loginApi(page.request)
  for (const path of [
    '/',
    '/pesan',
    '/ketentuan',
    admin + '/',
    admin + '/produk',
    admin + '/media',
    admin + '/promo',
    admin + '/pesanan',
    admin + '/pengaturan',
    admin + '/ketentuan',
    admin + '/laporan',
    admin + '/pembayaran',
  ]) {
    const response = await page.goto(path)
    expect(response?.status(), path).toBe(200)
    if (path.startsWith(admin)) {
      await expect(page.locator('#owner-name')).toBeVisible()
      await expect(page.locator('#main')).not.toContainText('Fitur belum tersedia')
      if (path === admin + '/pengaturan' || path === admin + '/ketentuan')
        await expect(page.locator('#content-form')).toBeVisible()
    }
    if (path === '/') await expect(page.locator('#order')).toBeVisible()
    if (path === '/pesan') await expect(page.locator('#entry')).toBeVisible()
    if (path === '/ketentuan') await expect(page.locator('#terms-cutoff')).toContainText('WIB')
    await page.evaluate(async () => {
      await document.fonts.ready
    })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      path,
    ).toBe(true)
  }
})
test('rute privat tidak bocor melalui Static Assets', async ({ request }) => {
  for (const path of [
    '/admin',
    '/admin/produk/index.html',
    '/admin/index.html',
    '/api/dashboard',
    '/api/session',
    '/tidak-ada',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
  expect((await request.get(admin + '/api/session')).status()).toBe(401)
  await loginApi(request)
  expect((await request.get(admin + '/api/storefront')).status()).toBe(404)
  const owner = await request.get(admin + '/api/session')
  expect(owner.status()).toBe(200)
  expect(owner.headers()['cache-control']).toContain('no-store')
})
