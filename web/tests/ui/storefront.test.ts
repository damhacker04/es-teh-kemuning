import { describe, it, expect, vi, afterEach } from 'vitest'
import { clearCart, rememberCart, readCart } from '../../src/ui/storefront/cart-storage'
import { markPending, pendingKey } from '../../src/ui/storefront/order-intent'
import { quoteItems, quoteOrder } from '../../src/modules/orders/domain/quote'
import type { OrderInput, Variant } from '../../src/modules/orders/domain/types'

const order: OrderInput = {
  items: [
    { variantId: 'a', qty: 2 },
    { variantId: 'b', qty: 1 },
  ],
  purpose: 'biasa',
  delivery: 'ambil',
  neededOn: '2099-01-01',
  notes: 'Catatan privat',
  catalogVersion: 2,
  policyVersion: 1,
}
const original: Variant = {
  id: 'a',
  productId: 'original',
  productName: 'Teh',
  slug: 'original',
  size: 'medium',
  volumeMl: 540,
  unitPriceIdr: 5000,
}
const menu: Variant[] = [
  original,
  {
    ...original,
    id: 'b',
    slug: 'leci',
    productId: 'leci',
    productName: 'Leci',
    size: 'pending',
    volumeMl: null,
    unitPriceIdr: null,
  },
]

describe('Subtotal di keranjang', () => {
  it('sama dengan nilai yang ditinjau dan tetap memisahkan harga tertunda', () => {
    const cart = quoteItems([...order.items, { variantId: 'a', qty: 3 }], menu)
    expect(cart).toMatchObject({ totalCups: 6, mediumCups: 5, pendingCups: 1, subtotalIdr: 25000 })
    expect(cart.items).toHaveLength(2)
    expect(
      quoteOrder(
        {
          ...order,
          items: [
            { variantId: 'b', qty: 1 },
            { variantId: 'a', qty: 5 },
          ],
        },
        menu,
        '2026-01-01',
      ),
    ).toMatchObject({ subtotalIdr: cart.subtotalIdr, items: cart.items })
    expect(quoteItems([{ variantId: 'b', qty: 2 }], menu).subtotalIdr).toBeNull()
  })
  it('menolak jumlah berlebih dan varian yang ditarik', () => {
    expect(() => quoteItems([...order.items, { variantId: 'a', qty: 9999 }], menu)).toThrow(
      /Jumlah/,
    )
    expect(() => quoteItems(order.items, [original])).toThrow(/tidak tersedia/)
  })
})

describe('Pilihan pelanggan pada tab aktif', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('hanya memulihkan kunci pengiriman yang sesuai dengan kontrak server', () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      setItem: saved.set.bind(saved),
      getItem: saved.get.bind(saved),
      removeItem: saved.delete.bind(saved),
    })
    markPending('bukan-kode')
    expect(pendingKey()).toBeUndefined()
    const key = crypto.randomUUID()
    markPending(key)
    expect(pendingKey()).toBe(key)
    markPending()
    expect(pendingKey()).toBeUndefined()
  })
  it('hanya mengingat pilihan dan revisi, serta dapat dibersihkan', () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      setItem: saved.set.bind(saved),
      getItem: saved.get.bind(saved),
      removeItem: saved.delete.bind(saved),
    })
    const extra = {
      ...order,
      reference: 'kode privat',
      items: [{ variantId: 'a', qty: 1, unitPriceIdr: 5 }],
    }
    rememberCart(extra)
    const safe = {
      purpose: 'biasa',
      delivery: 'ambil',
      neededOn: '2099-01-01',
      catalogVersion: 2,
      policyVersion: 1,
      items: [{ variantId: 'a', qty: 1 }],
    }
    expect(readCart()).toEqual(safe)
    expect(JSON.parse([...saved.values()][0]!)).toEqual(safe)
    clearCart()
    expect(saved.size).toBe(0)
  })
  it('mengabaikan JSON rusak dan pilihan yang tidak sah', () => {
    for (const text of [
      '{',
      JSON.stringify({ ...order, items: [null] }),
      JSON.stringify({ ...order, delivery: 'x' }),
      JSON.stringify({ ...order, items: [{ variantId: 'a', qty: 0 }] }),
      JSON.stringify({ ...order, items: [...order.items, ...order.items] }),
    ]) {
      vi.stubGlobal('sessionStorage', { getItem: () => text })
      expect(readCart()).toBeUndefined()
    }
  })
  it('tetap berjalan jika penyimpanan ditolak', () => {
    vi.stubGlobal('sessionStorage', undefined)
    expect(() => rememberCart(order)).not.toThrow()
    expect(readCart()).toBeUndefined()
    expect(() => clearCart()).not.toThrow()
  })
})
