import { expect, test } from '@playwright/test'
import { admin, loginPage } from './admin'

const png = {
  name: 'uji-galeri.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
}

test('galeri mengunggah, menampilkan, dan mengarsipkan foto setelah persetujuan', async ({
  page,
}) => {
  await loginPage(page, '/media')
  const library = page.locator('#media-library')
  const upload = page.waitForResponse(
    (r) => r.url() === admin + '/api/media' && r.request().method() === 'POST',
  )
  await library.getByLabel('Berkas foto').setInputFiles(png)
  const response = await upload
  expect(response.status()).toBe(201)
  const { id } = await response.json()
  const path = admin + '/api/media/' + id
  const tile = library.locator('[data-media-id="' + id + '"]')
  await expect(tile).toContainText('1 × 1 px')
  await expect(tile.locator('img')).toHaveJSProperty('naturalWidth', 1)
  await expect(library.getByRole('status').filter({ hasText: 'berhasil diunggah' })).toBeVisible()
  await tile.getByRole('button', { name: /Pratinjau foto/ }).click()
  const viewer = page.getByRole('dialog', { name: 'Pratinjau foto' })
  await expect(viewer.locator('img')).toHaveAttribute('src', '/api/media/' + id)
  await viewer.getByRole('button', { name: 'Tutup' }).click()
  const archive = tile.getByRole('button', { name: /Arsipkan foto/ })
  const dialog = page.getByRole('dialog', { name: 'Arsipkan foto ini?' })
  await archive.click()
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(tile).toBeVisible()
  await archive.click()
  const removed = page.waitForResponse((r) => r.url() === path && r.request().method() === 'DELETE')
  await dialog.getByRole('button', { name: 'Arsipkan foto' }).click()
  expect((await removed).status()).toBe(200)
  await expect(tile).toHaveCount(0)
  await expect(library).toContainText('Foto berhasil diarsipkan')
  expect((await page.request.get(path)).status()).toBe(404)
})

test('galeri menolak foto tidak sah dan tidak mengirim ulang bila koneksi putus', async ({
  page,
}) => {
  let writes = 0
  await page.route(admin + '/api/media', async (route) => {
    if (route.request().method() === 'POST') {
      writes++
      await route.abort('failed')
    } else await route.continue()
  })
  await loginPage(page, '/media')
  const library = page.locator('#media-library')
  const input = library.getByLabel('Berkas foto')
  await input.setInputFiles({ ...png, buffer: Buffer.from('bukan gambar') })
  await expect(library).toContainText('File tidak dapat dibaca')
  await input.setInputFiles({ ...png, buffer: Buffer.alloc(3 * 1024 * 1024 + 1) })
  await expect(library).toContainText('Pilih satu foto hingga 3 MiB')
  expect(writes).toBe(0)
  await input.setInputFiles(png)
  await expect(library).toContainText('Hasil perubahan belum diketahui')
  const refresh = library.getByRole('button', { name: 'Muat ulang daftar' })
  await refresh.click()
  await expect(refresh).toBeHidden()
  expect(writes).toBe(1)
})

test('mengonversi AVIF lokal dan hanya menyimpan WebP di galeri', async ({ page }) => {
  await loginPage(page, '/media')
  // Fixture piksel abu-abu 16 × 16 tanpa metadata pribadi.
  const avif = {
    name: 'uji.avif',
    mimeType: 'image/avif',
    buffer: Buffer.from(
      'AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAOptZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABDgABAAAAAAAAACIAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAamlwcnAAAABLaXBjbwAAAAxhdjFDgSACAAAAABNjb2xybmNseAABAA0AAIAAAAAUaXNwZQAAAAAAAAAQAAAAEAAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAACptZGF0EgAKCDgM/9hAQ0AIMhQQAAAAFLm5dCtNFF9CSEqOuRvFgA==',
      'base64',
    ),
  }
  const upload = page.waitForResponse(
    (response) => response.url() === admin + '/api/media' && response.request().method() === 'POST',
    { timeout: 7000 },
  )
  await page.getByLabel('Berkas foto').setInputFiles(avif)
  const response = await upload
  expect(response.status()).toBe(201)
  expect(response.request().headers()['content-type']).toBe('image/webp')
  const { id, width, height } = await response.json()
  expect([width, height]).toEqual([16, 16])
  const file = await page.request.get(admin + '/api/media/' + id)
  expect(file.headers()['content-type']).toBe('image/webp')
  const tile = page.locator('[data-media-id="' + id + '"]')
  await tile.getByRole('button', { name: /Arsipkan foto/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Arsipkan foto' }).click()
  await expect(tile).toHaveCount(0)
})
