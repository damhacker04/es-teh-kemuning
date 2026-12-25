import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import type { Policies, Settings } from '../../src/contracts/management'
import type { OrderDetail } from '../../src/contracts/order-view'
import type { Storefront } from '../../src/ui/storefront/catalog'
import { admin, loginPage } from './admin'

const settings = admin + '/api/settings'
const policies = admin + '/api/policies'

async function read<T>(request: APIRequestContext, url: string): Promise<T> {
  const response = await request.get(url)
  await expect(response).toBeOK()
  return response.json()
}

// D1 dibagi antarskenario dalam satu eksekusi. Pulihkan isi awal melalui API
// dengan versi terbaru agar revisi tetap maju, termasuk jika sebuah asersi gagal.
async function restore(request: APIRequestContext, before: Settings | Policies) {
  const url = 'faq' in before ? policies : settings
  const { version } = await read<{ version: number }>(request, url)
  if (version === before.version) return
  const { csrfToken } = await read<{ csrfToken: string }>(request, admin + '/api/session')
  const data =
    'faq' in before
      ? { ...before, version }
      : { ...before, version, confirmWhatsappNumber: before.whatsappNumber }
  const result = await request.patch(url, {
    headers: { Origin: admin, 'X-CSRF-Token': csrfToken },
    data,
  })
  await expect(result).toBeOK()
  expect(await read(request, url)).toEqual({ ...before, version: version + 1 })
}

async function review(owner: Page) {
  await owner.locator('#publish-content').click()
  await expect(owner.locator('#publish-review')).toBeVisible()
}

async function publish(owner: Page, url: string, status = 200) {
  await owner.bringToFront()
  await review(owner)
  const saved = owner.waitForResponse((r) => r.url() === url && r.request().method() === 'PATCH')
  await owner.locator('#publish-confirm').click()
  expect((await saved).status()).toBe(status)
  await expect(owner.locator('#content-status')).toContainText(
    status === 200 ? 'berhasil diterbitkan' : /versi/i,
  )
}

async function fitsScreen(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}

test('profil, jadwal dan kontak baru hanya terlihat pelanggan sesudah diterbitkan', async ({
  page,
  context,
}, info) => {
  const owner = await context.newPage()
  await loginPage(owner, '/pengaturan')
  const before = await read<Settings>(owner.request, settings)
  const menu = await read<Storefront>(page.request, '/api/storefront')
  const profile = {
    name: 'Kedai Uji Kemuning',
    location: 'Stand uji sebelah aula',
    opensAt: '07:15',
    closesAt: '18:45',
    orderCutoff: '14:30',
    whatsappNumber: '6280000000000',
  }
  try {
    await expect(owner.locator('#name')).toHaveValue(before.name)
    for (const [id, value] of Object.entries(profile)) await owner.locator('#' + id).fill(value)
    await owner.locator('#confirmWhatsappNumber').fill(profile.whatsappNumber)
    await fitsScreen(owner)
    await owner.screenshot({ path: info.outputPath('profil.png'), fullPage: true })
    await review(owner)
    await owner.locator('#publish-cancel').click()
    await expect(owner.locator('#publish-review')).toBeHidden()
    await expect(owner.locator('#name')).toHaveValue(profile.name)
    expect(await read(owner.request, settings)).toEqual(before)
    expect(await read(page.request, '/api/storefront')).toMatchObject({
      catalogVersion: menu.catalogVersion,
      name: before.name,
      whatsappNumber: before.whatsappNumber,
    })
    await publish(owner, settings)
    expect(await read(page.request, '/api/storefront')).toMatchObject({
      ...profile,
      catalogVersion: menu.catalogVersion + 1,
      policyVersion: menu.policyVersion,
    })
    await page.bringToFront()
    await page.goto('/ketentuan')
    await expect(page.locator('footer .brand')).toHaveText(profile.name)
    await expect(page.locator('#terms-hours')).toHaveText('07.15–18.45 WIB')
    await expect(page.locator('#terms-cutoff')).toHaveText('Pukul 14.30 WIB')
    await expect(page.locator('[data-policy=pickup]')).toContainText(profile.location)
    await expect(page.locator('details:has([data-policy=pickup]) .pending-badge')).toHaveCount(0)
    const destination = 'https://wa.me/' + profile.whatsappNumber
    const contact = page.locator('footer a[data-whatsapp]')
    await expect(contact).toBeVisible()
    await expect(contact).toHaveAttribute('href', destination)
    await page.goto('/kontak')
    await expect(page.locator('main a').first()).toHaveAttribute('href', destination)
    await owner.bringToFront()
    await owner.locator('#whatsappNumber').fill('')
    await owner.locator('#publish-content').click()
    await expect(owner.locator('#publish-review')).toBeHidden()
    await owner.locator('#clear-whatsapp').check()
    await publish(owner, settings)
    expect(await read(page.request, '/api/storefront')).toMatchObject({ whatsappNumber: null })
    await page.bringToFront()
    await page.reload()
    await expect(page.locator('main a[href^="https://wa.me/"]')).toHaveCount(0)
    await expect(page.locator('main')).toContainText('Nomor WhatsApp toko belum tersedia')
  } finally {
    await restore(owner.request, before)
  }
  await page.reload()
  await expect(page.locator('main')).toContainText('Nomor WhatsApp toko belum tersedia')
})

test('ketentuan dan FAQ terbit mengharuskan tinjauan ulang lalu DP mengikuti aturan saat pesanan disimpan', async ({
  page,
  context,
}, info) => {
  const owner = await context.newPage()
  await loginPage(owner, '/ketentuan')
  const before = await read<Policies>(owner.request, policies)
  const neededOn = '2099-11-14'
  const count = async () =>
    (await read<{ total: number }>(owner.request, admin + '/api/orders?date=' + neededOn)).total
  const initialCount = await count()
  const notes = 'Pisahkan es saat diambil'
  const question = 'Apa yang dibawa ke stan?'
  const answer = 'Tunjukkan <b>kode</b> permintaan di layar.'
  const check = page.getByRole('button', { name: 'Periksa pesanan' })
  await page.bringToFront()
  await page.goto('/pesan?rasa=original')
  await page.locator('#qty').fill('50')
  await page.locator('#add-drink').click()
  await page.locator('input[name=purpose][value=acara]').check()
  await page.locator('#date').fill(neededOn)
  await page.locator('#notes').fill(notes)
  await check.click()
  await expect(page.locator('#review-guidance')).toContainText('DP 50%')
  let reference: string
  try {
    await owner.bringToFront()
    await owner.locator('#minimumMedium').fill('60')
    await owner.locator('#depositPercent').fill('40')
    await owner.locator('#settlementDaysBefore').fill('2')
    await owner.locator('#leadDays51To200').fill('3')
    await owner.locator('#add-faq').click()
    const row = owner.locator('#faq-list .faq-row').last()
    await row.locator('input[name=question]').fill(question)
    await row.locator('textarea[name=answer]').fill(answer)
    await row.locator('input[name=pending]').check()
    await fitsScreen(owner)
    await owner.screenshot({ path: info.outputPath('aturan.png'), fullPage: true })
    await publish(owner, policies)

    const terms = await context.newPage()
    await terms.goto('/ketentuan')
    await expect(terms.locator('[data-policy=minimum]')).toContainText('60 cup Medium')
    await expect(terms.locator('[data-policy=preparation]')).toContainText('H-3')
    await expect(terms.locator('[data-policy=payment]')).toContainText('40%')
    const faq = terms.locator('#additional-faq details').filter({ hasText: question })
    await expect(faq.locator('.pending-badge')).toBeVisible()
    await expect(faq.locator('p')).toHaveText(answer)
    await expect(faq.locator('p b')).toHaveCount(0)
    await terms.close()

    await page.bringToFront()
    const stale = page.waitForResponse('**/api/orders?summary=1')
    await page.locator('#save').click()
    const rejected = await stale
    expect(rejected.status()).toBe(409)
    expect(await rejected.json()).toMatchObject({ code: 'catalogChanged' })
    await expect(page.locator('#invalid')).toContainText('aturan berubah')
    await expect(page.locator('#minimum-progress')).toContainText('Kurang 10 cup Medium')
    await expect(page.locator('#notes')).toHaveValue(notes)
    await expect(page.locator('#date')).toHaveValue(neededOn)
    await check.click()
    await expect(page.locator('#invalid')).toContainText('minimal 60 cup Medium')
    await expect(page.locator('#review')).toBeHidden()
    await page.locator('#cart input').fill('60')
    await check.click()
    await expect(page.locator('#review-guidance')).toContainText('DP 40%')
    await expect(page.locator('#review-guidance')).toContainText('12 November 2099')
    await expect(page.locator('#review-total')).toContainText('300.000')
    expect(await count()).toBe(initialCount)
    await page.locator('#save').click()
    await expect(page.locator('#reference')).toHaveText(/^D17-[A-Z0-9]{6}$/)
    reference = await page.locator('#reference').innerText()
    expect(await count()).toBe(initialCount + 1)
  } finally {
    await restore(owner.request, before)
  }

  // Pengaturan sudah dipulihkan. Dasar konfirmasi tetap kebijakan saat pelanggan menyetujui.
  await owner.bringToFront()
  await owner.goto(admin + '/pesanan')
  await owner.locator('#reference').fill(reference)
  await owner.locator('#lookup').getByRole('button', { name: 'Cari', exact: true }).click()
  await owner.locator('#orders a').filter({ hasText: reference }).click()
  await owner.locator('#open-confirm').click()
  await expect(owner.locator('#confirm-dp-label')).toContainText('40%')
  await expect(owner.locator('#confirm-dp-total')).toContainText('120.000')
  await owner.locator('#confirm-agreed').check()
  await owner.locator('#confirm-save').click()
  await expect(owner.locator('#action-preparing')).toBeVisible()
  const id = new URL(owner.url()).hash.split('/').at(-1)
  const detail = await read<OrderDetail>(owner.request, admin + '/api/orders/' + id)
  expect(detail).toMatchObject({
    reference,
    notes,
    status: 'confirmed',
    finalAmountIdr: 300000,
    depositDueIdr: 120000,
    policyVersion: before.version + 1,
    policies: { minimumMedium: 60, depositPercent: 40 },
  })
})

test('jam, nomor dan batas verifikasi diperiksa sebelum penerbitan profil', async ({ page }) => {
  await page.route(admin + '/api/session', async (route) => {
    const response = await route.fetch()
    const session = await response.json()
    await route.fulfill({ json: { ...session, correctionUntil: session.serverTime - 1 } })
  })
  await loginPage(page, '/pengaturan')
  const initial = await read<Settings>(page.request, settings)
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PATCH') writes.push(request.url())
  })
  const submit = page.locator('#publish-content')
  await expect(submit).toBeDisabled()
  const close = page.locator('#closesAt')
  await close.fill(initial.opensAt)
  await submit.click()
  await expect(close).toBeFocused()
  await expect(page.locator('#publish-review')).toBeHidden()
  await close.fill(initial.closesAt)
  await page.locator('#whatsappNumber').fill('6280000000000')
  const repeat = page.locator('#confirmWhatsappNumber')
  await repeat.fill('6280000000011')
  await submit.click()
  await expect(repeat).toBeFocused()
  await repeat.fill('6280000000000')
  await submit.click()
  await expect(page.locator('#content-status')).toContainText('masuk kembali')
  await expect(page.locator('#publish-review')).toBeHidden()
  await page.locator('#whatsappNumber').fill(initial.whatsappNumber ?? '')
  await expect(submit).toBeDisabled()
  await page.locator('#name').fill('Profil sementara')
  await review(page)
  await expect(page.locator('#review-changes')).toContainText('Profil sementara')
  await page.keyboard.press('Escape')
  await expect(page.locator('#publish-review')).toBeHidden()
  expect(writes).toEqual([])
  expect(await read(page.request, settings)).toEqual(initial)
})

test('editor ketentuan memulihkan data dan menutup tinjauan saat pemilik keluar di tab lain', async ({
  page,
  context,
}) => {
  await page.route(policies, (route) => route.abort('failed'), { times: 1 })
  await loginPage(page, '/ketentuan')
  await expect(page.locator('#content-status')).toContainText('belum bisa dimuat')
  await expect(page.locator('#publish-content')).toBeDisabled()
  await page.locator('#reload-content').click()
  await expect(page.locator('#content-form')).toBeVisible()
  const before = await read<Policies>(page.request, policies)
  await page.locator('#depositPercent').fill('101')
  await page.locator('#publish-content').click()
  await expect(page.locator('#depositPercent')).toBeFocused()
  await page.locator('#depositPercent').fill('35')
  await page.locator('#leadDays51To200').fill('0')
  await page.locator('#settlementDaysBefore').fill('0')
  await expect(page.locator('#preview-lines')).toContainText('Hari yang sama')
  await review(page)
  await expect(page.locator('#review-changes')).toContainText('35 %')
  expect(await read(page.request, policies)).toEqual(before)
  const other = await context.newPage()
  await other.goto(admin + '/')
  await other.locator('#logout').click()
  await expect(other).toHaveURL(admin + '/login')
  await expect(page.locator('#admin-shell')).toBeEmpty()
  await expect(page.locator('#publish-review,#content-form')).toHaveCount(0)
  await other.close()
})

test('dua tab pengaturan menjaga versi terbit saat draf lama dikonfirmasi', async ({
  page,
  context,
}) => {
  await loginPage(page, '/pengaturan')
  const before = await read<Settings>(page.request, settings)
  await page.locator('#name').fill('Draf sebelumnya')
  const other = await context.newPage()
  await other.goto(admin + '/pengaturan')
  try {
    await other.locator('#name').fill('Profil tab kedua')
    await publish(other, settings)
    await publish(page, settings, 409)
    expect(await read(page.request, '/api/storefront')).toMatchObject({ name: 'Profil tab kedua' })
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('#reload-content').click()
    await expect(page.locator('#name')).toHaveValue('Profil tab kedua')
    await expect(page.locator('#publish-content')).toBeVisible()
  } finally {
    await restore(page.request, before)
  }
})

test('respons terbit ketentuan hilang sesudah commit, muat ulang memeriksa versi tanpa menulis dua kali', async ({
  page,
}) => {
  await loginPage(page, '/ketentuan')
  const before = await read<Policies>(page.request, policies)
  const expected = {
    ...before,
    version: before.version + 1,
    policies: { ...before.policies, leadDaysOver200: 9 },
  }
  let writes = 0
  try {
    await page.locator('#leadDaysOver200').fill('9')
    await page.locator('#add-faq').click()
    const rows = page.locator('#faq-list .faq-row')
    await rows.last().locator('button[data-remove]').click()
    await expect(rows).toHaveCount(before.faq.length)
    await page.route(policies, async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue()
      writes++
      const committed = await route.fetch()
      expect(committed.status()).toBe(200)
      await route.abort('failed')
    })
    await review(page)
    await page.locator('#publish-confirm').click()
    await expect(page.locator('#content-status')).toContainText('belum diketahui')
    await expect(page.locator('#publish-content')).toBeDisabled()
    await expect(page.locator('#leadDaysOver200')).toHaveValue('9')
    expect(await read(page.request, policies)).toEqual(expected)

    page.once('dialog', (dialog) => dialog.accept())
    const reloaded = page.waitForResponse(
      (r) => r.url() === policies && r.request().method() === 'GET',
    )
    await page.locator('#reload-content').click()
    expect((await reloaded).status()).toBe(200)
    await expect(page.locator('#content-form')).toBeVisible()
    await expect(page.locator('#leadDaysOver200')).toBeEnabled()
    await expect(page.locator('#leadDaysOver200')).toHaveValue('9')
    expect(await read(page.request, policies)).toEqual(expected)
    expect(writes).toBe(1)
  } finally {
    await restore(page.request, before)
  }
})
