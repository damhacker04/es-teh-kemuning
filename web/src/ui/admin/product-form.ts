import type { ProductInput } from '../../modules/catalog/domain/product'
import { hasActivePrices } from '../../modules/catalog/domain/product'
import { money } from '../../shared/idr'

export const sizes = ['kecil', 'medium', 'besar'] as const
export type Size = (typeof sizes)[number]
export const sizeLabels = { kecil: 'Kecil', medium: 'Medium', besar: 'Besar' }
export type SizeFields = { size: Size; volume: string; price: string }
export type ProductFields = Omit<ProductInput, 'variants' | 'pricesPaused' | 'displayOrder'> & {
  displayOrder: string
  priced: boolean
  rows: SizeFields[]
}

export function productSlug(name: string) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 96)
    .replace(/^-|-$/g, '')
}

export function unitPrice(text: string) {
  const value = text.trim()
  if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(value)) return null
  const number = Number(value.replaceAll('.', ''))
  return number >= 1 && number <= 100_000_000 ? number : null
}

type Validation = { value: ProductInput } | { field: string; error: string }

export function parseProduct(fields: ProductFields): Validation {
  const name = fields.name.trim()
  if (!name || name.length > 100)
    return { field: 'product-name', error: 'Isi nama produk hingga 100 karakter.' }
  const slug = fields.slug.trim()
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 96)
    return {
      field: 'product-slug',
      error: 'Gunakan huruf kecil, angka, dan tanda hubung di antara kata untuk alamat produk.',
    }
  if (!/^\d{1,5}$/.test(fields.displayOrder.trim()))
    return { field: 'product-order', error: 'Isi urutan dari 0 sampai 99.999 tanpa tanda baca.' }

  const variants: ProductInput['variants'] = []
  for (const { size, volume, price } of fields.rows) {
    if (!volume.trim() && !price.trim()) continue
    const volumeMl = Number(volume.trim())
    if (!/^\d+$/.test(volume.trim()) || volumeMl < 1 || volumeMl > 10_000)
      return {
        field: 'volume-' + size,
        error: 'Isi volume ' + sizeLabels[size] + ' antara 1 dan 10.000 ml tanpa tanda baca.',
      }
    const unitPriceIdr = unitPrice(price)
    if (unitPriceIdr === null)
      return {
        field: 'price-' + size,
        error: 'Isi harga ' + sizeLabels[size] + ' dalam rupiah utuh antara Rp1 dan Rp100.000.000.',
      }
    variants.push({ size, volumeMl, unitPriceIdr })
  }
  if (!variants.length && fields.priced)
    return {
      field: 'volume-kecil',
      error: 'Isi volume dan harga minimal satu ukuran sebelum mengaktifkan harga.',
    }
  const pricesPaused = !fields.priced && variants.length > 0
  if (!variants.length) variants.push({ size: 'pending', volumeMl: null, unitPriceIdr: null })
  return {
    value: {
      name,
      slug,
      displayOrder: Number(fields.displayOrder),
      photoId: fields.photoId,
      published: fields.published,
      variants,
      pricesPaused,
    },
  }
}

export function priceRange(product: ProductInput) {
  if (!hasActivePrices(product)) return 'Menunggu harga'
  const prices = product.variants.flatMap((v) => (v.unitPriceIdr === null ? [] : [v.unitPriceIdr]))
  const low = Math.min(...prices)
  const high = Math.max(...prices)
  return low === high ? money(low) : money(low) + ' – ' + money(high)
}

export function productStatus(product: ProductInput) {
  return !product.published ? 'Draf' : hasActivePrices(product) ? 'Aktif' : 'Belum aktif'
}

export function cupArt(slug: string) {
  return slug.startsWith('hijau') ? '/brand/hijau.svg' : '/brand/original.svg'
}

export function variantSummary(product: ProductInput, size: Size) {
  const v = product.variants.find((v) => v.size === size)
  return v ? v.volumeMl + ' ml · ' + money(v.unitPriceIdr) : '—'
}
