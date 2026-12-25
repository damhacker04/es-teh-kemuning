import { describe, expect, it } from 'vitest'
import {
  parseProduct,
  productSlug,
  priceRange,
  unitPrice,
  type ProductFields,
} from '../../src/ui/admin/product-form'

const form: ProductFields = {
  name: '  Es Teh Ören  ',
  slug: 'es-teh-oren',
  published: true,
  priced: true,
  photoId: null,
  displayOrder: '0',
  rows: [
    { size: 'kecil', volume: '', price: '' },
    { size: 'medium', volume: '540', price: '5.000' },
  ],
}

describe('Isian katalog', () => {
  it('membentuk alamat produk yang stabil tanpa tanda hubung berulang', () => {
    expect(productSlug(form.name)).toBe(form.slug)
    expect(productSlug('  Apel / Lemon -- 2 ')).toBe('apel-lemon-2')
    expect(productSlug('A'.repeat(95) + ' b')).toHaveLength(95)
  })
  it('menangani rupiah utuh dengan pemisah ribuan tanpa pembulatan', () => {
    for (const [text, amount] of [
      ['5.000', 5000],
      [' 25000 ', 25000],
      ['100.000.000', 100000000],
    ] as const)
      expect(unitPrice(text)).toBe(amount)
    for (const text of [
      '10.00',
      '1,25',
      '4.123.56',
      '1e4',
      '0',
      '-1',
      '100000001',
      'Rp5.000',
      '5000a',
    ])
      expect(unitPrice(text)).toBeNull()
  })
  it('memisahkan harga aktif, harga dijeda dan permintaan tanpa harga', () => {
    expect(parseProduct(form)).toMatchObject({
      value: {
        name: 'Es Teh Ören',
        pricesPaused: false,
        variants: [{ size: 'medium', volumeMl: 540, unitPriceIdr: 5000 }],
      },
    })
    const paused = parseProduct({ ...form, priced: false })
    expect(paused).toMatchObject({
      value: { pricesPaused: true, variants: [{ unitPriceIdr: 5000 }] },
    })
    if ('value' in paused) expect(priceRange(paused.value)).toBe('Menunggu harga')
    expect(parseProduct({ ...form, priced: false, rows: [] })).toMatchObject({
      value: {
        pricesPaused: false,
        variants: [{ size: 'pending', volumeMl: null, unitPriceIdr: null }],
      },
    })
  })
  it('menunjuk kolom bermasalah tanpa menghapus ukuran lain', () => {
    for (const [patch, field] of [
      [{ name: ' ' }, 'product-name'],
      [{ slug: 'a--b' }, 'product-slug'],
      [{ displayOrder: '-1' }, 'product-order'],
      [{ rows: [] }, 'volume-kecil'],
      [{ rows: [{ size: 'besar', volume: '', price: '5.000' }] }, 'volume-besar'],
      [{ rows: [{ size: 'besar', volume: '10001', price: '5.000' }] }, 'volume-besar'],
      [{ rows: [{ size: 'besar', volume: '500', price: '' }] }, 'price-besar'],
    ] as [Partial<ProductFields>, string][])
      expect(parseProduct({ ...form, ...patch })).toMatchObject({ field })
  })
})
