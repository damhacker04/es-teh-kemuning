import { describe, expect, it, vi } from 'vitest'
import { submitOrder } from '../../src/modules/orders/application/submit'
import type { OrderWriter } from '../../src/modules/orders/application/ports'
import { quoteOrder } from '../../src/modules/orders/domain/quote'
import { canTransition } from '../../src/modules/orders/domain/status'
import { OrderError, type OrderInput, type Variant } from '../../src/modules/orders/domain/types'

const today = '2028-02-28'
const medium: Variant = {
  id: 'original-medium',
  productId: 'original',
  productName: 'Es Teh Original',
  slug: 'original',
  size: 'medium',
  volumeMl: 540,
  unitPriceIdr: 5000,
}
const large: Variant = {
  id: 'hijau-besar',
  productId: 'hijau',
  productName: 'Es Teh Hijau',
  slug: 'hijau',
  size: 'besar',
  volumeMl: 660,
  unitPriceIdr: 7000,
}
const pending: Variant = {
  id: 'leci-pending',
  productId: 'leci',
  productName: 'Es Teh Leci',
  slug: 'leci',
  size: 'pending',
  volumeMl: null,
  unitPriceIdr: null,
}
const variants = [medium, large, pending]
const item = (qty: number, variant = medium) => ({ variantId: variant.id, qty })
const order: OrderInput = {
  items: [item(2), item(3, large)],
  purpose: 'biasa',
  delivery: 'ambil',
  neededOn: today,
  notes: '',
  catalogVersion: 2,
  policyVersion: 1,
}
const quote = (changes: Partial<OrderInput>) =>
  quoteOrder({ ...order, ...changes }, variants, today)

describe('Tinjauan pesanan', () => {
  it('menggabungkan varian sama dan hanya memakai harga dari katalog', () => {
    const untrusted = { ...item(1), unitPriceIdr: 1 }
    const result = quote({ items: [untrusted, item(3, large), item(1)] })
    expect(result).toMatchObject({ totalCups: 5, mediumCups: 2, subtotalIdr: 31000 })
    expect(result.items).toHaveLength(2)
    expect(result.items).toContainEqual({ ...medium, qty: 2 })
  })

  it('memisahkan jumlah cup, Medium, dan subtotal yang sudah pasti', () => {
    const mixed = quote({ items: [item(49), item(1, pending)] })
    expect(mixed).toMatchObject({ totalCups: 50, mediumCups: 49, subtotalIdr: 245000 })
    expect(mixed.warnings.join(' ')).toContain('H-1')
    expect(quote({ items: [item(1, pending)] }).subtotalIdr).toBeNull()
  })

  it('memberlakukan minimum Medium untuk acara atau antar', () => {
    const items = [item(49), item(1, pending), item(1, large)]
    expect(() => quote({ items, purpose: 'acara' })).toThrow(/50 cup Medium/)
    expect(() => quote({ items, delivery: 'antar' })).toThrow(/50 cup Medium/)
    expect(quote({ items: [item(1)] }).subtotalIdr).toBe(5000)
    expect(quote({ items: [item(50)], purpose: 'acara', delivery: 'antar' }).subtotalIdr).toBe(
      250000,
    )
  })

  it('membedakan batas jadwal dan harga khusus tanpa memberi diskon otomatis', () => {
    for (const qty of [51, 200]) {
      expect(quote({ items: [item(qty)] }).warnings.join(' ')).toContain('51–200')
    }
    const mixed = quote({ items: [item(200), item(1, large)] })
    expect(mixed.warnings.join(' ')).toContain('H-7')
    expect(mixed.warnings.join(' ')).not.toContain('Harga khusus')
    const bulk = quote({ items: [item(201)], neededOn: '2028-03-06' })
    expect(bulk.warnings.join(' ')).not.toContain('H-7')
    expect(bulk.warnings.join(' ')).toContain('Harga khusus')
    expect(bulk.subtotalIdr).toBe(1005000)
  })

  it.each(['', '2028-02-27', '2028-02-31', '2029-02-29', '2028-04-31', '2028-2-29'])(
    'menolak tanggal lampau atau tidak sah "%s"',
    (neededOn) => {
      expect(() => quote({ neededOn })).toThrow(OrderError)
    },
  )
  it('menerima tanggal kabisat dan menghitung tepat H-1', () => {
    expect(quote({ neededOn: '2028-02-29', items: [item(50)] }).warnings).toEqual([])
  })

  it('menolak keranjang kosong, varian asing, jumlah di luar batas dan catatan terlalu panjang', () => {
    for (const items of [[], [{ variantId: 'asing', qty: 1 }], [item(1), item(9999)]]) {
      expect(() => quote({ items })).toThrow(OrderError)
    }
    for (const qty of [0, -1, 0.5, 10000, NaN, Infinity]) {
      expect(() => quote({ items: [item(qty)] })).toThrow(OrderError)
    }
    expect(() => quote({ notes: 'a'.repeat(501) })).toThrow(OrderError)
  })

  it('memeriksa bilangan bulat rupiah pada harga, perkalian dan penjumlahan', () => {
    for (const unitPriceIdr of [null, -1, 0, 1.5, Number.MAX_SAFE_INTEGER]) {
      expect(() => quoteOrder(order, [large, { ...medium, unitPriceIdr }], today)).toThrow(
        OrderError,
      )
    }
    const expensive = { ...medium, unitPriceIdr: Number.MAX_SAFE_INTEGER }
    const input = { ...order, items: [item(1), item(1, large)] }
    expect(() => quoteOrder(input, [large, expensive], today)).toThrow(OrderError)
  })
})

describe('Pengiriman permintaan', () => {
  function setup() {
    const writer = {
      findByKey: vi.fn<OrderWriter['findByKey']>().mockResolvedValue(null),
      createOnce: vi
        .fn<OrderWriter['createOnce']>()
        .mockResolvedValue({ kind: 'created', reference: 'D17-A' }),
    }
    const catalog = { load: vi.fn(async () => ({ catalogVersion: 2, policyVersion: 1, variants })) }
    const fingerprint = vi.fn(async (value: string) => value)
    return { writer, catalog, todayWib: today, fingerprint }
  }

  it('mengembalikan kode yang sama sebelum mengecek ulang katalog atau tanggal WIB', async () => {
    const deps = setup()
    const first = { ...order, notes: '  Jam 10\r\npagi ' }
    expect(await submitOrder(first, 'abc', deps)).toEqual({ kind: 'created', reference: 'D17-A' })
    const saved = deps.writer.createOnce.mock.calls[0]
    if (!saved) throw new Error('Permintaan belum disimpan')
    expect(saved[0].notes).toBe('Jam 10\npagi')
    expect(saved[1].subtotalIdr).toBe(31000)
    expect(saved[2]).toBe('abc')
    deps.writer.findByKey.mockResolvedValue({ reference: 'D17-A', fingerprint: saved[3] })
    deps.todayWib = '2028-03-01'
    const retry = { ...order, notes: 'Jam 10\npagi', items: [item(1), item(3, large), item(1)] }
    expect(await submitOrder(retry, 'abc', deps)).toEqual({ kind: 'replayed', reference: 'D17-A' })
    expect(await submitOrder(order, 'abc', deps)).toEqual({ kind: 'keyConflict' })
    expect(deps.catalog.load).toHaveBeenCalledTimes(1)
    expect(deps.writer.createOnce).toHaveBeenCalledTimes(1)
  })

  it('pemulihan saja tidak menyimpan draf meskipun revisi dan tanggal masih sesuai', async () => {
    const deps = setup()
    expect(await submitOrder(order, 'abc', deps, 'recover')).toEqual({ kind: 'catalogChanged' })
    expect(deps.catalog.load).not.toHaveBeenCalled()
    expect(deps.writer.createOnce).not.toHaveBeenCalled()
  })

  it('meminta tinjauan ulang jika salah satu revisi berubah', async () => {
    const deps = setup()
    for (const change of [{ catalogVersion: 1 }, { policyVersion: 2 }]) {
      expect(await submitOrder({ ...order, ...change }, 'abc', deps)).toEqual({
        kind: 'catalogChanged',
      })
    }
    expect(deps.writer.createOnce).not.toHaveBeenCalled()
  })

  it('meneruskan konflik dari transaksi akhir bila katalog berubah selama proses', async () => {
    const deps = setup()
    deps.writer.createOnce.mockResolvedValue({ kind: 'catalogChanged' })
    expect(await submitOrder(order, 'abc', deps)).toEqual({ kind: 'catalogChanged' })
  })
})

it('mengikuti urutan pemenuhan dan menutup status akhir', () => {
  expect(canTransition('requested', 'confirmed')).toBe(true)
  expect(canTransition('requested', 'completed')).toBe(false)
  expect(canTransition('confirmed', 'preparing')).toBe(true)
  expect(canTransition('preparing', 'ready')).toBe(true)
  expect(canTransition('ready', 'completed')).toBe(true)
  expect(canTransition('ready', 'cancelled')).toBe(true)
  for (const status of ['completed', 'cancelled', 'rejected', 'expired'] as const) {
    expect(canTransition(status, 'requested')).toBe(false)
  }
})
