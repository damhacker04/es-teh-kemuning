import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const admin = 'http://127.0.0.1:8788'

export async function loginApi(request: APIRequestContext) {
  const result = await request.post(admin + '/api/auth/login', {
    headers: { Origin: admin, 'Content-Type': 'application/json' },
    data: {},
    maxRedirects: 0,
  })
  expect(result.status()).toBe(200)
  expect(await result.json()).toMatchObject({ redirect: '/' })
}

export async function loginPage(page: Page, path = '/') {
  await page.goto(admin + path)
  await expect(page).toHaveURL(
    (url) =>
      url.origin === admin && url.pathname === '/login' && url.searchParams.get('next') === path,
  )
  await expect(page.locator('#orders')).toHaveCount(0)
  await page.getByRole('button', { name: 'Masuk sebagai pemilik lokal' }).click()
  await expect(page).toHaveURL(admin + path)
  await expect(page.locator('#owner-name')).toHaveText('Om Agus (lokal)')
  await expect(page.locator('#session-label')).toContainText('Sesi lokal')
  await expect(page.locator('#session-end')).toContainText('WIB')
}
