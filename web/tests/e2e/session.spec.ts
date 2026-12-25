import { expect, test } from '@playwright/test'
import { admin, loginApi, loginPage } from './admin'

test('akun lokal harus masuk dan data tetap tertutup setelah keluar dan kembali', async ({
  page,
}) => {
  for (const path of ['/api/session', '/api/dashboard', '/api/orders']) {
    const denied = await page.request.get(admin + path)
    expect(denied.status()).toBe(401)
    expect(denied.headers()['cache-control']).toContain('no-store')
  }
  await loginPage(page, '/pesanan')
  await page.getByLabel('Kode permintaan').fill('D17-ABC123')
  await page
    .getByRole('navigation', { name: 'Pengelolaan toko' })
    .getByRole('link', { name: 'Laporan' })
    .click()
  await expect(page.locator('#results')).toContainText('Kas bersih')
  await page.getByRole('button', { name: 'Keluar', exact: true }).click()
  await expect(page).toHaveURL(admin + '/login')
  await expect(page.getByRole('button', { name: 'Masuk sebagai pemilik lokal' })).toBeVisible()
  expect((await page.request.get(admin + '/api/session')).status()).toBe(401)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Masuk sebagai pemilik lokal' })).toBeVisible()
  await expect(page.locator('#orders, #results, #owner-name, #reference')).toHaveCount(0)
})

test('verifikasi gagal menutup layar dan akses kedaluwarsa meminta login baru', async ({
  page,
}) => {
  await loginApi(page.request)
  let reads = 0
  await page.route('**/api/dashboard', async (route) => {
    reads++
    await route.fulfill({ status: 401, json: { error: 'Sesi kedaluwarsa' } })
  })
  await page.route('**/api/session', (route) => route.abort('failed'), { times: 1 })
  await page.goto(admin + '/')
  await expect(page.getByRole('heading', { name: 'Sesi belum dapat diperiksa.' })).toBeVisible()
  expect(reads).toBe(0)
  await page.getByRole('button', { name: 'Periksa sesi lagi' }).click()
  await expect(page.getByRole('link', { name: 'Masuk kembali' })).toBeVisible()
  await expect(page.locator('#orders,#owner-name')).toHaveCount(0)
  expect(reads).toBe(1)
})

test('status keluar yang belum pasti tidak mengulang permintaan secara otomatis', async ({
  page,
}) => {
  await loginPage(page)
  let attempts = 0
  await page.route('**/api/auth/logout', async (route) => {
    attempts++
    await route.abort('failed')
  })
  await page.getByRole('button', { name: 'Keluar', exact: true }).click()
  await expect(page.locator('#session-message')).toContainText('Sesi mungkin masih aktif')
  await expect(page.locator('#owner-name,#orders')).toHaveCount(0)
  await page.getByRole('button', { name: 'Periksa sesi lagi' }).click()
  await expect(page.locator('#owner-name')).toBeVisible()
  expect(attempts).toBe(1)
})

test('memeriksa ulang laporan yang terus dibuka setelah sesi dicabut', async ({ page }) => {
  await page.clock.install()
  await loginPage(page, '/laporan')
  await expect(page.locator('#results')).toContainText('Kas bersih')
  await page.context().clearCookies()
  await page.clock.fastForward(61000)
  await expect(page.getByRole('link', { name: 'Masuk kembali' })).toBeVisible()
  await expect(page.locator('#results,#owner-name')).toHaveCount(0)
})

test('masa sesi mengikuti jam server walau jam HP keliru', async ({ page }) => {
  await page.clock.install({ time: new Date('2039-01-01T00:00:00Z') })
  await loginApi(page.request)
  await page.route('**/api/session', async (route) => {
    const response = await route.fetch()
    const session = await response.json()
    await route.fulfill({ json: { ...session, sessionExpiresAt: session.serverTime + 10 } })
  })
  await page.goto(admin + '/')
  await expect(page.locator('#owner-name')).toBeVisible()
  await page.clock.fastForward(11000)
  await expect(page.getByRole('link', { name: 'Masuk kembali' })).toBeVisible()
  await expect(page.locator('#orders,#owner-name')).toHaveCount(0)
})
