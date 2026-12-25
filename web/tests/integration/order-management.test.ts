import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { adminClient, publicOrigin } from './admin-client'
import type { Header, OrderDetail } from '../../src/modules/orders/application/manage'
import { D1OrderAdmin } from '../../src/modules/orders/adapters/d1-order-admin'
import { agreement } from '../../src/modules/orders/domain/confirmation'

const path = '/api/orders'
const order = {
  items: [{ variantId: 'original-medium', qty: 50 }],
  purpose: 'acara',
  delivery: 'ambil',
  neededOn: '2099-01-01',
  notes: '10.00 WIB',
  catalogVersion: 1,
  policyVersion: 1,
}
const terms = { version: 1, shippingIdr: 0, finalAmountIdr: 250000, depositDueIdr: 125000 }

async function prepare(data: unknown = order) {
  const api = await adminClient()
  const saved = await api.send('POST', path, data)
  expect(saved.status).toBe(201)
  const header = await saved.json<Header>()
  const url = path + '/' + header.id
  const read = async () => (await api.get(url)).json<OrderDetail>()
  const confirm = (body: unknown) => api.send('POST', url + '/confirm', body)
  const change = (body: unknown) => api.send('POST', url + '/transitions', body)
  return { ...api, url, header, read, confirm, change }
}

describe('Pesanan admin', () => {
  it('membatasi katalog pesanan ke pemilik dan menolak atribut manual dari situs pelanggan', async () => {
    const { get, send, publicFetch } = await adminClient()
    const catalog = path + '/catalog'
    expect((await publicFetch(catalog)).status).toBe(404)
    const response = await get(catalog)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(await response.json()).toMatchObject({
      catalogVersion: 1,
      policyVersion: 1,
      policies: { minimumMedium: 50, depositPercent: 50 },
      variants: expect.arrayContaining([
        expect.objectContaining({ id: 'original-medium', unitPriceIdr: 5000 }),
        expect.objectContaining({ id: 'leci-pending', unitPriceIdr: null }),
      ]),
    })
    expect((await send('POST', catalog, {})).status).toBe(405)
    for (const extra of [{ manualChannel: 'stand' }, { neededTime: '10:00' }]) {
      const web = await publicFetch(path, {
        method: 'POST',
        headers: {
          Origin: publicOrigin,
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ ...order, ...extra, turnstileToken: 'checked' }),
      })
      expect(web.status).toBe(422)
    }
    expect(await (await get(path)).json()).toMatchObject({ total: 0 })
    expect((await send('POST', '/api/auth/logout', {})).status).toBe(200)
    expect((await get(catalog)).status).toBe(401)
  })

  it('memvalidasi asal dan jam WIB serta mengenali pengiriman ulang sesudah revisi katalog', async () => {
    const { get, send } = await adminClient()
    const key = crypto.randomUUID()
    const manual = { ...order, manualChannel: 'stand', neededTime: '00:00' }
    const create = (extra: object = {}) => send('POST', path, { ...manual, ...extra }, key)
    for (const manualChannel of ['web', 'telepon', null]) {
      expect((await create({ manualChannel })).status).toBe(422)
    }
    for (const neededTime of ['9:30', '24:00', '23:60', '10:30:00', 930]) {
      expect((await create({ neededTime })).status).toBe(422)
    }
    const saved = await create()
    expect(saved.status).toBe(201)
    const header = await saved.json<Header>()
    await env.DB.prepare('UPDATE site_settings SET catalog_version=2').run()
    const stale = await send('POST', path, manual)
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ code: 'catalogChanged' })
    for (const changed of [
      { manualChannel: 'whatsapp' },
      { neededTime: '00:01' },
      { neededTime: null },
    ]) {
      const conflict = await create(changed)
      expect(conflict.status).toBe(409)
      expect(await conflict.json()).toMatchObject({ code: 'keyConflict' })
    }
    const replay = await create()
    expect(replay.status).toBe(200)
    expect(await replay.json()).toEqual(header)
    expect(await (await get(path)).json()).toMatchObject({ total: 1 })
    expect(await (await get(path + '/' + header.id)).json()).toMatchObject({
      manualChannel: 'stand',
      requestedNeededTime: '00:00',
      neededTime: '00:00',
      version: 1,
    })
  })

  it('mengurutkan antrean dan jadwal WIB tanpa menganggap subtotal sebagian sebagai estimasi', async () => {
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
    const request = { ...order, neededOn: today, manualChannel: 'whatsapp' }
    const { header, read, confirm, get, send, change } = await prepare({
      ...request,
      neededTime: '13:30',
    })
    const early = await send('POST', path, { ...request, neededTime: '08:00' })
    expect(early.status).toBe(201)
    const morning = await early.json<Header>()
    const mixed = await send('POST', path, {
      ...request,
      neededTime: null,
      items: [...order.items, { variantId: 'leci-pending', qty: 2 }],
    })
    expect(mixed.status).toBe(201)
    const pending = await mixed.json<Header>()
    expect(await (await get(path)).json()).toMatchObject({
      orders: [
        { id: morning.id, neededTime: '08:00', estimatedIdr: 250000 },
        { id: header.id, neededTime: '13:30', estimatedIdr: 250000 },
        { id: pending.id, neededTime: null, totalCups: 52, estimatedIdr: null },
      ],
    })
    expect((await confirm({ ...terms, neededTime: null })).status).toBe(200)
    expect(await read()).toMatchObject({ requestedNeededTime: '13:30', neededTime: null })
    expect((await send('POST', path + '/' + morning.id + '/confirm', terms)).status).toBe(200)
    const dashboard = async () => (await get('/api/dashboard')).json()
    expect(await dashboard()).toMatchObject({
      date: today,
      today: 2,
      completedToday: 0,
      pending: 1,
      schedule: [
        { id: morning.id, neededTime: '08:00', finalAmountIdr: 250000 },
        { id: header.id, neededTime: null, finalAmountIdr: 250000 },
      ],
      orders: expect.arrayContaining([
        expect.objectContaining({ id: pending.id, estimatedIdr: null }),
      ]),
    })
    for (const [i, status] of ['preparing', 'ready', 'completed'].entries()) {
      expect((await change({ version: 2 + i, status })).status).toBe(200)
    }
    expect(await dashboard()).toMatchObject({
      today: 2,
      completedToday: 1,
      schedule: [{ id: morning.id }],
    })
  })

  it('memprioritaskan pesanan hari ini dan menghitung jatuh tempo dari revisi yang tersimpan', async () => {
    const { header, get, send, confirm, url } = await prepare()
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
    expect((await confirm({ ...terms, neededOn: today })).status).toBe(200)
    for (let i = 0; i < 21; i++) {
      expect((await send('POST', path, order)).status).toBe(201)
    }
    const dashboard = async () => (await get('/api/dashboard')).json<{ orders: Header[] }>()
    const result = await dashboard()
    expect(result).toMatchObject({ pending: 21, today: 1, depositPending: 1, settlementDue: 1 })
    expect(result.orders[0]?.id).toBe(header.id)
    expect(result.orders).toHaveLength(20)
    const page2 = await (await get('/api/orders?page=2')).json<{ orders: Header[] }>()
    expect(page2.orders).toHaveLength(2)
    const payment = {
      version: 2,
      type: 'deposit',
      amountIdr: 125000,
      merchantReference: 'TEST-DP',
      paidAt: Math.floor(Date.now() / 1000),
      merchantVerified: true,
    }
    expect((await send('POST', url + '/payments', payment)).status).toBe(201)
    expect(await dashboard()).toMatchObject({
      depositPending: 0,
      settlementDue: 1,
      cashIdr: 125000,
    })
    expect(
      (
        await send('POST', url + '/payments', {
          ...payment,
          type: 'settlement',
          version: 3,
          merchantReference: 'TEST-LUNAS',
        })
      ).status,
    ).toBe(201)
    expect(await dashboard()).toMatchObject({
      depositPending: 0,
      settlementDue: 0,
      cashIdr: 250000,
    })
  })
  it('mengulangi permintaan per pemilik, memisahkan kunci publik dan menjaga ringkasan awal', async () => {
    const { send, publicFetch } = await adminClient()
    const key = crypto.randomUUID()
    const create = (payload: unknown) => send('POST', path, payload, key)
    expect((await create({ ...order, source: 'web' })).status).toBe(422)
    expect(
      (await create({ ...order, items: [{ variantId: 'original-medium', qty: 49 }] })).status,
    ).toBe(422)
    const first = await create(order)
    expect(first.status).toBe(201)
    const header = await first.json<Header>()
    const replay = await send('POST', path, order, key.toUpperCase())
    expect(replay.status).toBe(200)
    expect(await replay.json()).toEqual(header)
    expect((await create({ ...order, notes: 'Beda' })).status).toBe(409)
    expect(await env.DB.prepare('SELECT count(*) FROM audit_log').first('count(*)')).toBe(1)
    const publicSend = () =>
      publicFetch(path + '?summary=1', {
        method: 'POST',
        headers: {
          Origin: publicOrigin,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ ...order, turnstileToken: 'checked' }),
      })
    const web = await publicSend()
    expect(web.status).toBe(201)
    const result = await web.json<{ reference: string }>()
    expect(result.reference).not.toEqual(header.reference)
    expect(result).toEqual({
      reference: result.reference,
      summary: {
        totalCups: 50,
        mediumCups: 50,
        pendingCups: 0,
        subtotalIdr: 250000,
        purpose: 'acara',
        delivery: 'ambil',
        neededOn: '2099-01-01',
      },
    })
    await env.DB.prepare(
      "UPDATE product_variants SET unit_price_idr=9000 WHERE id='original-medium'",
    ).run()
    await env.DB.prepare('UPDATE site_settings SET catalog_version=2').run()
    expect(await (await publicSend()).json()).toEqual(result)
    expect((await publicFetch(path + '/' + header.id)).status).toBe(404)
  })

  it('membatasi pencarian, tanggal, status dan halaman untuk antrean', async () => {
    const { get, send, header } = await prepare()
    expect((await send('POST', path, { ...order, neededOn: '2099-01-02' })).status).toBe(201)
    const list = async (q: string) => (await get(path + '?' + q)).json()
    expect(await list('page=1&limit=1')).toMatchObject({
      total: 2,
      page: 1,
      orders: [{ id: header.id, totalCups: 50 }],
    })
    expect(await list('page=2&limit=1')).toMatchObject({
      total: 2,
      orders: [{ neededOn: '2099-01-02' }],
    })
    expect(await list('date=2099-01-02&status=requested')).toMatchObject({ total: 1 })
    expect(await list('from=2099-01-03')).toMatchObject({ total: 0 })
    expect(await list('reference=' + header.reference)).toMatchObject({
      total: 1,
      orders: [{ source: 'admin' }],
    })
    for (const bad of [
      'limit=0',
      'page=-1',
      'date=2099-02-31',
      'to=2099-02-01&from=2099-02-02',
      'status=abc',
      'filter=other',
    ])
      expect((await get(path + '?' + bad)).status).toBe(422)
    expect((await get(path + '/missing')).status).toBe(404)
  })

  it('mewajibkan penyelesaian tiap baris tertunda dan menghitung ulang total, ongkir serta DP', async () => {
    const { read, confirm } = await prepare({
      ...order,
      manualChannel: 'whatsapp',
      neededTime: '10:00',
      delivery: 'antar',
      items: [...order.items, { variantId: 'leci-pending', qty: 2 }],
    })
    const original = await read()
    const line = original.items.find((i) => i.size === 'pending')
    if (!line) throw new Error('Varian Leci belum tersedia')
    expect(original).not.toHaveProperty('request_fingerprint')
    expect(original).not.toHaveProperty('idempotency_key')
    const resolution = { itemId: line.id, size: 'besar', unitPriceIdr: 9000 }
    const valid = {
      version: 1,
      shippingIdr: 10000,
      adjustmentIdr: -3000,
      adjustmentReason: 'Harga disepakati',
      finalAmountIdr: 275000,
      depositBasis: 'withoutShipping',
      depositDueIdr: 132500,
      resolutions: [resolution],
      neededOn: '2099-01-04',
      neededTime: '23:59',
    }
    for (const invalid of [
      { resolutions: [] },
      { resolutions: [resolution, resolution] },
      { resolutions: [{ ...resolution, itemId: 'lain' }] },
      { resolutions: [{ ...resolution, size: 'pending' }] },
      { adjustmentReason: '' },
      { finalAmountIdr: 270000 },
      { depositDueIdr: 125000 },
      { depositBasis: undefined },
      { neededOn: '2000-01-01' },
      { neededTime: '24:00' },
      { manualChannel: 'stand' },
      { requestedNeededTime: '08:00' },
      { shippingIdr: -1 },
      { shippingIdr: 1.5 },
    ])
      expect((await confirm({ ...valid, ...invalid })).status).toBe(422)
    expect(await read()).toEqual(original)
    const response = await confirm(valid)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      version: 2,
      status: 'confirmed',
      finalAmountIdr: 275000,
    })
    const after = await read()
    expect(after).toMatchObject({
      manualChannel: 'whatsapp',
      requestedNeededOn: order.neededOn,
      neededOn: valid.neededOn,
      requestedNeededTime: '10:00',
      neededTime: valid.neededTime,
      depositBasis: 'withoutShipping',
      balanceIdr: 275000,
      netPaidIdr: 0,
      depositDueIdr: 132500,
    })
    expect(after.items).toContainEqual({
      ...line,
      resolvedSize: 'besar',
      resolvedUnitPriceIdr: 9000,
    })
    expect(after.history.map((e) => e.status)).toEqual(['confirmed', 'requested'])
    expect((await confirm(valid)).status).toBe(409)
  })

  it('D1 melindungi asal dan jam awal serta membatalkan seluruh konfirmasi bila jam tidak sah', async () => {
    const { header, read, ownerId } = await prepare({
      ...order,
      manualChannel: 'stand',
      neededTime: '10:00',
      items: [...order.items, { variantId: 'leci-pending', qty: 2 }],
    })
    const original = await read()
    const pending = original.items.find((item) => item.size === 'pending')!
    const deal = agreement(
      original,
      {
        version: 1,
        shippingIdr: 0,
        adjustmentIdr: 0,
        depositDueIdr: 134000,
        resolutions: [{ itemId: pending.id, size: 'besar', unitPriceIdr: 9000 }],
      },
      '2098-12-31',
    )
    for (const sql of [
      "UPDATE orders SET version=2, manual_channel='whatsapp' WHERE id=?",
      "UPDATE orders SET version=2, requested_needed_time='11:00' WHERE id=?",
    ]) {
      await expect(env.DB.prepare(sql).bind(header.id).run()).rejects.toThrow()
    }
    // Kegagalan penulisan jam juga harus membatalkan penetapan harga varian sebelumnya.
    const store = new D1OrderAdmin(env.DB)
    await expect(store.confirm(header, { ...deal, neededTime: '24:00' }, ownerId)).rejects.toThrow()
    expect(await read()).toEqual(original)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM audit_log').first('n')).toBe(1)
    await store.confirm(header, deal, ownerId)
    await expect(
      env.DB.prepare("UPDATE orders SET version=3, needed_time='11:00' WHERE id=?")
        .bind(header.id)
        .run(),
    ).rejects.toThrow()
    expect(await read()).toMatchObject({
      status: 'confirmed',
      version: 2,
      finalAmountIdr: 268000,
      neededTime: '10:00',
    })
  })

  it('menolak lompatan status, konflik versi, dan perubahan setelah selesai', async () => {
    const { confirm, change, read, header } = await prepare()
    expect((await change({ version: 1, status: 'confirmed' })).status).toBe(422)
    expect((await change({ version: 1, status: 'completed' })).status).toBe(409)
    expect((await confirm({ ...terms, shippingIdr: 100 })).status).toBe(422)
    expect((await confirm(terms)).status).toBe(200)
    const store = new D1OrderAdmin(env.DB)
    const current = await read()
    expect((await change({ version: 2, status: 'preparing' })).status).toBe(200)
    const actor = await env.DB.prepare('SELECT id FROM admins WHERE active=1').first<string>('id')
    if (!actor) throw new Error('Pemilik uji belum dibuat')
    await expect(
      store.transition(current, 'cancelled', 'Permintaan usang', actor),
    ).rejects.toThrow()
    expect((await change({ version: 2, status: 'ready' })).status).toBe(409)
    expect((await change({ version: 3, status: 'ready' })).status).toBe(200)
    expect((await change({ version: 4, status: 'completed' })).status).toBe(200)
    expect(
      (await change({ version: 5, status: 'cancelled', reason: 'Sudah selesai' })).status,
    ).toBe(409)
    const done = await read()
    expect(done.history).toHaveLength(5)
    expect(done.completedAt).toBeGreaterThan(0)
    expect(
      await env.DB.prepare(
        "SELECT count(*) AS n FROM audit_log WHERE entity='order' AND entity_id=?",
      )
        .bind(header.id)
        .first('n'),
    ).toBe(5)
  })

  it('menyimpan alasan penutupan bersama pelaku tanpa mengonfirmasi permintaan', async () => {
    const { change, read } = await prepare()
    for (const status of ['expired', 'rejected', 'cancelled']) {
      expect((await change({ version: 1, status })).status).toBe(422)
    }
    expect((await change({ version: 1, status: 'expired', reason: 'Tidak ada chat' })).status).toBe(
      200,
    )
    const closed = await read()
    expect(closed.history[0]).toMatchObject({
      actor: 'Pemilik uji',
      reason: 'Tidak ada chat',
      status: 'expired',
    })
    expect(closed.finalAmountIdr).toBeNull()
  })

  it('menggunakan aturan saat permintaan diterima dan membatalkan mutasi ketika akses dicabut', async () => {
    const { read, ownerId, send, confirm, header } = await prepare()
    await env.DB.prepare(
      `
      UPDATE site_settings SET policy_version=2,
        policies_json=json_set(policies_json,'$.depositPercent',40,'$.minimumMedium',60)
    `,
    ).run()
    expect((await send('POST', path, { ...order, policyVersion: 2 })).status).toBe(422)
    expect((await confirm({ ...terms, depositDueIdr: 100000 })).status).toBe(422)
    const current = await read()
    expect(current.policies.depositPercent).toBe(50)
    const deal = agreement(current, { ...terms, adjustmentIdr: 0, resolutions: [] }, '2098-12-31')
    await env.DB.prepare('UPDATE admins SET active=0').run()
    await expect(new D1OrderAdmin(env.DB).confirm(header, deal, ownerId)).rejects.toThrow()
    expect(await new D1OrderAdmin(env.DB).detail(header.id)).toEqual(current)
  })
})
