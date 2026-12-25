import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import type { Policies } from '../../src/contracts/management'
import type { OrderInput } from '../../src/modules/orders/domain/types'
import { admin, loginApi } from './admin'

const rules = admin + '/api/policies'
const regular = '**/api/orders?summary=1'
const recovery = regular + '&recover=1'
const note = 'Uji pesanan aula, es dipisah'

async function read<T>(request: APIRequestContext, url: string): Promise<T> {
  const response = await request.get(url)
  await expect(response).toBeOK()
  return response.json()
}

// Gunakan sesi API pemilik terpisah. Biarkan browser pelanggan hanya mengakses toko.
async function interrupt(
  page: Page,
  request: APIRequestContext,
  date: string,
  when: 'beforeCommit' | 'afterCommit',
) {
  await loginApi(request)
  const count = async () =>
    (await read<{ total: number }>(request, admin + '/api/orders?date=' + date)).total
  const baseline = await count()
  const writes: string[] = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (req.method() === 'POST' && url.pathname === '/api/orders') writes.push(url.search)
  })
  let reference = ''
  await page.route(
    regular,
    async (route) => {
      if (when === 'afterCommit') {
        const created = await route.fetch()
        expect(created.status()).toBe(201)
        reference = (await created.json()).reference
      }
      await route.abort('failed')
    },
    { times: 1 },
  )

  await page.goto('/pesan?rasa=original')
  await expect(page.locator('#variant')).toHaveValue('original-medium')
  await page.locator('#qty').fill('50')
  await page.locator('#add-drink').click()
  await page.locator('input[name=purpose][value=acara]').check()
  await page.locator('#date').fill(date)
  await page.locator('#notes').fill(note)
  await page.getByRole('button', { name: 'Periksa pesanan' }).click()
  const initial = page.waitForRequest(regular)
  await page.locator('#save').click()
  const first = await initial
  const key = first.headers()['idempotency-key']
  expect(key).toBeTruthy()
  const { catalogVersion, policyVersion }: OrderInput = first.postDataJSON()
  const original = {
    items: [{ variantId: 'original-medium', qty: 50 }],
    purpose: 'acara',
    delivery: 'ambil',
    neededOn: date,
    catalogVersion,
    policyVersion,
    notes: note,
  }
  expect(first.postDataJSON()).toMatchObject(original)
  await expect(page.locator('#failed')).toContainText('belum diketahui')
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(note)
  expect(await count()).toBe(baseline + (when === 'afterCommit' ? 1 : 0))
  expect(writes).toEqual(['?summary=1'])

  async function retry(notes: string, status: number) {
    await page.locator('#recovery-notes').fill(notes)
    const submitted = page.waitForResponse(recovery)
    await page.locator('#save').click()
    const response = await submitted
    expect(response.status()).toBe(status)
    expect(response.request().headers()['idempotency-key']).toBe(key)
    expect(response.request().postDataJSON()).toMatchObject({ ...original, notes })
    return response.json()
  }
  return { retry, count, baseline, reference, policyVersion, writes }
}

async function withNewMinimum(
  page: Page,
  request: APIRequestContext,
  originalVersion: number,
  run: () => Promise<void>,
) {
  const before = await read<Policies>(request, rules)
  expect(before.version).toBe(originalVersion)
  expect(before.policies.minimumMedium).toBe(50)
  const patch = async (data: Policies) => {
    const { csrfToken } = await read<{ csrfToken: string }>(request, admin + '/api/session')
    const saved = await request.patch(rules, {
      headers: { Origin: admin, 'X-CSRF-Token': csrfToken },
      data,
    })
    await expect(saved).toBeOK()
  }
  try {
    await patch({ ...before, policies: { ...before.policies, minimumMedium: 60 } })
    await page.reload()
    await expect(page.locator('#review')).toBeVisible()
    await expect(page.locator('#pending-save')).toBeVisible()
    await expect(page.locator('#recovery-notes')).toBeVisible()
    await expect(page.locator('#recovery-notes')).toHaveValue('')
    await expect(page.locator('#save')).toHaveText('Coba lagi')
    await run()
  } finally {
    const { version } = await read<Policies>(request, rules)
    if (version !== before.version) {
      await patch({ ...before, version })
      expect(await read(request, rules)).toEqual({ ...before, version: version + 1 })
    }
  }
}

test('respons hilang setelah disimpan, aturan baru tidak menghalangi pemulihan kode awal', async ({
  page,
  request,
}) => {
  const order = await interrupt(page, request, '2099-09-24', 'afterCommit')
  expect(order.reference).toMatch(/^D17-[A-Z0-9]{6}$/)
  await withNewMinimum(page, request, order.policyVersion, async () => {
    expect(order.writes).toHaveLength(1)
    expect(await order.retry('Catatan berbeda', 409)).toMatchObject({ code: 'keyConflict' })
    await expect(page.locator('#failed')).toBeVisible()
    await expect(page.locator('#recovery-notes')).toBeEditable()
    await expect(page.locator('#success')).toBeHidden()
    expect(await order.retry(note, 200)).toMatchObject({
      reference: order.reference,
      summary: { totalCups: 50, subtotalIdr: 250000 },
    })
    await expect(page.locator('#reference')).toHaveText(order.reference)
    await expect(page.locator('#saved-total')).toContainText('50 cup')
    await expect(page.locator('#pending-save')).toBeHidden()
    expect(await order.count()).toBe(order.baseline + 1)
    expect(order.writes).toEqual(['?summary=1', '?summary=1&recover=1', '?summary=1&recover=1'])
  })
})

test('koneksi putus sebelum tersimpan, pelanggan menyetujui ulang minimum baru sebelum menyimpan', async ({
  page,
  request,
}) => {
  const order = await interrupt(page, request, '2099-09-25', 'beforeCommit')
  await withNewMinimum(page, request, order.policyVersion, async () => {
    expect(order.writes).toHaveLength(1)
    expect(await order.retry(note, 409)).toMatchObject({ code: 'catalogChanged' })
    await expect(page.locator('#entry')).toBeVisible()
    await expect(page.locator('#pending-save')).toBeHidden()
    await expect(page.locator('#cart input')).toHaveValue('50')
    await expect(page.locator('#minimum-progress')).toContainText('Kurang 10 cup Medium')
    const check = page.getByRole('button', { name: 'Periksa pesanan' })
    await check.click()
    await expect(page.locator('#invalid')).toContainText('minimal 60 cup Medium')
    await expect(page.locator('#save')).toBeHidden()
    await page.locator('#cart input').fill('60')
    await check.click()
    await expect(page.locator('#review-total')).toContainText('300.000')
    await expect(page.locator('#save')).toHaveText('Simpan permintaan')
    expect(await order.count()).toBe(order.baseline)
    expect(order.writes).toHaveLength(2)
    const submitted = page.waitForResponse(regular)
    await page.locator('#save').click()
    const fresh = await submitted
    expect(fresh.status()).toBe(201)
    expect(fresh.request().postDataJSON()).toMatchObject({
      policyVersion: order.policyVersion + 1,
      items: [{ variantId: 'original-medium', qty: 60 }],
    })
    await expect(page.locator('#reference')).toHaveText(/^D17-[A-Z0-9]{6}$/)
    await expect(page.locator('#saved-total')).toContainText('60 cup')
    expect(await order.count()).toBe(order.baseline + 1)
    expect(order.writes).toEqual(['?summary=1', '?summary=1&recover=1', '?summary=1'])
  })
})
