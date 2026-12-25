import { expect, test } from '@playwright/test'
import type { Storefront } from '../../src/ui/storefront/catalog'

test('pilihan ukuran, gabung cup sejenis, koreksi jumlah dan hapus item', async ({ page }) => {
  await page.goto('/pesan?rasa=hijau')
  const small = page.locator('#size-options [data-size=kecil]')
  await small.click()
  await expect(small).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#variant')).toHaveValue('hijau-kecil')
  await page.locator('#qty-plus').click()
  await expect(page.locator('#qty')).toHaveValue('2')
  await page.locator('#add-drink').click()
  await page.locator('#qty').fill('3')
  await page.locator('#add-drink').click()
  const items = page.locator('#cart .cart-item')
  await expect(items).toHaveCount(1)
  await expect(items.locator('input')).toHaveValue('5')
  await expect(page.locator('#subtotal')).toContainText('Rp15.000')
  await items.locator('button.kurangi').click()
  await expect(page.locator('#subtotal')).toContainText('Rp12.000')
  await items.locator('input').fill('2.5')
  await expect(items.locator('input')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#subtotal')).not.toContainText('Rp')
  await items.locator('input').fill('4')
  await page.locator('#size-options [data-size=besar]').click()
  await page.locator('#qty').fill('1')
  await page.locator('#add-drink').click()
  await expect(items).toHaveCount(2)
  await expect(page.locator('#subtotal')).toContainText('Rp19.000')
  await items.filter({ hasText: 'Kecil' }).locator('button.remove').click()
  await expect(items).toHaveCount(1)
  await expect(page.locator('#subtotal')).toContainText('Rp7.000')
  await items.locator('input').fill('9999')
  await page.locator('#add-drink').click()
  await expect(page.locator('#feedback')).toContainText('9.999')
  await expect(items.locator('input')).toHaveValue('9999')
  await items.locator('button.remove').click()
  await expect(items).toHaveCount(0)
})

test('cup tertunda tidak menambah subtotal maupun minimum Medium untuk antar', async ({ page }) => {
  await page.goto('/pesan?rasa=leci')
  await page.locator('#add-drink').click()
  await expect(page.locator('#subtotal')).toContainText('Harga belum tersedia')
  await page.locator('#flavor-options [data-slug=original]').click()
  await expect(page.locator('#variant')).toHaveValue('original-medium')
  await page.locator('#qty').fill('49')
  await page.locator('#add-drink').click()
  await expect(page.locator('#subtotal')).toContainText('Rp245.000')
  await page.locator('input[name=delivery][value=antar]').check()
  await page.locator('#date').fill('2099-02-18')
  await expect(page.locator('#minimum-progress')).toContainText('Kurang 1 cup Medium')
  await expect(page.locator('#invalid')).toContainText('minimal 50 cup Medium')
  await page.locator('#cart .cart-item').filter({ hasText: 'Original' }).locator('.tambah').click()
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#summary')).toContainText('Rp250.000')
  await expect(page.locator('#review-guidance')).toContainText('51–200 cup')
  await expect(page.locator('#review-guidance')).toContainText('1 cup menunggu konfirmasi')
  await expect(page.locator('#review-guidance')).toContainText('ongkir')
  await page.locator('#edit').click()
  await expect(page.locator('#cart .cart-item')).toHaveCount(2)
  await expect(page.locator('input[name=delivery][value=antar]')).toBeChecked()
})

test('peringatan H-7 dan harga khusus mengikuti dua ambang berbeda dalam kalender WIB', async ({
  page,
}) => {
  // Pukul 00.15 WIB tanggal 2 Januari, meski mesin penguji masih tanggal 1 UTC.
  await page.clock.setFixedTime(new Date('2035-01-01T17:15:00Z'))
  await page.goto('/pesan?rasa=original')
  await expect(page.locator('#date')).toHaveAttribute('min', '2035-01-02')
  await page.locator('#date').fill('2035-01-08')
  await page.locator('#qty').fill('200')
  await page.locator('#add-drink').click()
  await page.locator('#size-options [data-size=besar]').click()
  await page.locator('#qty').fill('1')
  await page.locator('#add-drink').click()
  const guidance = page.locator('#order-guidance')
  await expect(guidance).toContainText('H-7')
  await expect(guidance).not.toContainText('Harga khusus di atas')
  await page.locator('#cart .cart-item').filter({ hasText: 'Medium' }).locator('input').fill('201')
  await expect(guidance).toContainText('Harga khusus di atas 200')
  await expect(page.locator('#subtotal')).toContainText('Rp1.012.000')
  await page.locator('#date').fill('2035-01-09')
  await expect(guidance).not.toContainText('H-7')
})

test('keranjang hanya dipulihkan di tab semula, tanpa catatan atau harga lama', async ({
  page,
  context,
}) => {
  const menu: Storefront = await (await page.request.get('/api/storefront')).json()
  await page.route('**/api/storefront', (route) => route.fulfill({ json: menu }))
  await page.goto('/pesan?rasa=hijau')
  await page.locator('#qty').fill('50')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-03-04')
  await page.locator('input[name=purpose][value=acara]').check()
  await page.locator('#notes').fill('Catatan pribadi uji')
  const stored = await page.evaluate(() => sessionStorage.getItem('dapoer.cart.v1'))
  expect(stored).toContain('hijau-medium')
  expect(stored).not.toMatch(/Catatan pribadi|unitPrice|subtotal|5000/)
  const other = await context.newPage()
  await other.goto('/pesan')
  await expect(other.locator('#entry')).toBeVisible()
  await expect(other.locator('#cart input')).toHaveCount(0)
  await other.close()
  await page.goto('/ketentuan')
  menu.catalogVersion++
  menu.variants = menu.variants.map((v) =>
    v.id === 'hijau-medium' ? { ...v, unitPriceIdr: 6000 } : v,
  )
  await page.goto('/pesan')
  await expect(page.locator('#restored')).toContainText('Katalog atau aturan berubah')
  await expect(page.locator('#cart input')).toHaveValue('50')
  await expect(page.locator('#subtotal')).toContainText('Rp300.000')
  await expect(page.locator('input[name=purpose][value=acara]')).toBeChecked()
  await expect(page.locator('#date')).toHaveValue('2099-03-04')
  await expect(page.locator('#notes')).toHaveValue('')
})

test('jika penyimpanan tab tidak tersedia pelanggan tetap bisa memeriksa pesanan', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Penyimpanan dinonaktifkan', 'SecurityError')
      },
    })
  })
  await page.goto('/pesan?rasa=original')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-03-04')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  await expect(page.locator('#summary')).toContainText('Rp5.000')
})

test('muat ulang hanya memulihkan baris valid setelah jumlah dikosongkan dan item lain dihapus', async ({
  page,
}) => {
  await page.goto('/pesan?rasa=original')
  for (const size of ['kecil', 'medium', 'besar']) {
    await page.locator('#size-options [data-size=' + size + ']').click()
    await page.locator('#add-drink').click()
  }
  const items = page.locator('#cart .cart-item')
  await expect(items).toHaveCount(3)
  await items.filter({ hasText: 'Kecil' }).locator('input').fill('')
  await items.filter({ hasText: 'Medium' }).locator('button.remove').click()
  await expect(items).toHaveCount(2)
  await page.reload()
  await expect(items).toHaveCount(1)
  await expect(items).toContainText('Besar')
  await expect(page.locator('#subtotal')).toContainText('Rp7.000')
})

test('muat ulang setelah respons hilang memakai kunci lama hingga catatan cocok dan kode pulih', async ({
  page,
}) => {
  const note = 'Uji catatan khusus pesanan'
  const attempts: {
    key: string
    status: number
    notes: string
    code?: string
    reference?: string
  }[] = []
  await page.route('**/api/orders?summary=1', async (route) => {
    const response = await route.fetch()
    const { reference, code } = await response.json()
    const request = route.request()
    attempts.push({
      key: request.headers()['idempotency-key']!,
      status: response.status(),
      notes: request.postDataJSON().notes,
      code,
      reference,
    })
    // D1 sudah menulis permintaan pertama. Putuskan hanya respons ke browser.
    if (attempts.length === 1) await route.abort('failed')
    else await route.fulfill({ response })
  })
  await page.goto('/pesan?rasa=hijau')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-08-13')
  await page.locator('#notes').fill(note)
  const review = page.getByRole('button', { name: 'Periksa pesanan' })
  const save = page.locator('#save')
  await review.click()
  await save.click()
  await expect(page.locator('#failed')).toContainText('belum diketahui')
  const first = attempts[0]!
  expect(first.status).toBe(201)
  expect(first.reference).toMatch(/^D17-/)
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(note)

  page.once('dialog', (dialog) => dialog.accept())
  await page.reload()
  await expect(page.locator('#pending-save')).toBeVisible()
  await expect(page.locator('#notes')).toHaveValue('')
  await page.locator('#new-request').click()
  await expect(page.locator('#confirm-new')).toBeVisible()
  await page.locator('#cancel-new').click()
  await expect(page.locator('#confirm-new')).toBeHidden()
  expect(attempts).toHaveLength(1)
  await review.click()
  await save.click()
  await expect(page.locator('#failed')).toBeVisible()
  expect(attempts[1]).toMatchObject({ key: first.key, status: 409, code: 'keyConflict', notes: '' })
  await page.locator('#edit').click()
  await page.locator('#notes').fill(note)
  await review.click()
  await save.click()
  await expect(page.locator('#reference')).toHaveText(first.reference!)
  expect(attempts).toHaveLength(3)
  expect(attempts[2]).toMatchObject({ key: first.key, status: 200, notes: note })
  await page.reload()
  await expect(page.locator('#entry')).toBeVisible()
  await expect(page.locator('#pending-save')).toBeHidden()
  await expect(page.locator('#cart input')).toHaveCount(0)
})

test('verifikasi yang gagal dapat diulang tanpa menghapus catatan atau mengirim otomatis', async ({
  page,
}) => {
  const data: Storefront = await (await page.request.get('/api/storefront')).json()
  data.turnstileSiteKey = 'uji-lokal'
  await page.route('**/api/storefront', (r) => r.fulfill({ json: data }))
  let attempts = 0
  await page.route('https://challenges.cloudflare.com/turnstile/**', (r) => {
    attempts++
    if (attempts === 1) return r.abort()
    return r.fulfill({
      contentType: 'application/javascript',
      body: `window.turnstile={
      render(el,options){options.callback(options.action === "order_submit" ? "verifikasi-uji" : "aksi-berbeda");return "widget"}
    }`,
    })
  })
  let sent = 0
  await page.route('**/api/orders*', (route) => {
    sent++
    expect(route.request().postDataJSON().turnstileToken).toBe('verifikasi-uji')
    return route.fulfill({ status: 201, json: { reference: 'D17-CONTOH' } })
  })
  await page.goto('/pesan')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-08-10')
  await page.locator('#notes').fill('Es sedikit')
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  const retry = page.getByRole('button', { name: 'Ulangi verifikasi' })
  await expect(retry).toBeVisible()
  await expect(page.locator('#save')).toBeDisabled()
  await retry.click()
  await expect(page.locator('#save')).toBeEnabled()
  await expect(page.locator('#summary')).toContainText('Es sedikit')
  expect(sent).toBe(0)
  await page.locator('#save').dblclick()
  await expect(page.locator('#reference')).toHaveText('D17-CONTOH')
  expect(sent).toBe(1)
})

test('simpan eksplisit, koreksi penolakan, lalu salin manual atau kirim kode tanpa catatan', async ({
  page,
}) => {
  const menu: Storefront = await (await page.request.get('/api/storefront')).json()
  menu.whatsappNumber = '6280000000000'
  await page.route('**/api/storefront', (route) => route.fulfill({ json: menu }))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  const reference = 'D17-K7M4P9'
  const sent: string[] = []
  await page.route('**/api/orders*', (route) => {
    sent.push(route.request().postDataJSON().notes)
    return route.fulfill(
      sent.length === 1
        ? { status: 422, json: { error: 'Periksa kembali catatan.' } }
        : { status: 201, json: { reference, summary: { totalCups: 2, subtotalIdr: 10000 } } },
    )
  })
  await page.goto('/pesan?rasa=original&whatsappNumber=contoh')
  await page.locator('#qty').fill('2')
  await page.locator('#add-drink').click()
  await page.locator('#date').fill('2099-05-04')
  await page.locator('#notes').fill('Uji <em>catatan</em>')
  const review = page.getByRole('button', { name: 'Periksa pesanan' })
  await review.click()
  await expect(page.locator('#summary')).toContainText('Uji <em>catatan</em>')
  await expect(page.locator('#summary em')).toHaveCount(0)
  await expect(page.locator('#whatsapp')).toBeHidden()
  expect(sent).toEqual([])
  await page.locator('#save').click()
  await expect(page.locator('#failed')).toContainText('Periksa kembali catatan')
  await page.locator('#edit').click()
  await expect(page.locator('#notes')).toHaveValue('Uji <em>catatan</em>')
  await page.locator('#notes').fill('PRIVAT')
  await review.click()
  await page.locator('#save').click()
  await expect(page.locator('#reference')).toHaveText(reference)
  expect(sent).toEqual(['Uji <em>catatan</em>', 'PRIVAT'])
  await expect(page.locator('#success')).toContainText('Menunggu konfirmasi')
  const wa = page.locator('#whatsapp')
  await expect(wa).toBeVisible()
  const link = new URL(await wa.evaluate((a: HTMLAnchorElement) => a.href))
  expect(link.origin + link.pathname).toBe('https://wa.me/' + menu.whatsappNumber)
  expect([...link.searchParams.keys()]).toEqual(['text'])
  expect(link.searchParams.get('text')).toContain(reference)
  expect(decodeURIComponent(link.href)).not.toContain('PRIVAT')
  await page.locator('#copy').click()
  await expect(page.locator('#copied')).toContainText(/manual|pilih/i)
  const manual = page.locator('#manual-summary')
  await expect(manual).toHaveValue(reference)
  await page.locator('#copy-order').click()
  await expect(manual).toBeVisible()
  await expect(manual).toHaveValue(/Es Teh Original/)
  const summary = await manual.inputValue()
  expect(summary).toContain(reference)
  expect(summary).toContain('Rp10.000')
  expect(summary).not.toContain('PRIVAT')
  await page.goto('/pesan')
  await expect(page.locator('#entry')).toBeVisible()
  await expect(page.locator('#cart input')).toHaveCount(0)
})
