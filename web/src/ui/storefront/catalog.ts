import type { Variant } from '../../modules/orders/domain/types'

export interface Storefront {
  name: string
  whatsappNumber: string | null
  catalogVersion: number
  policyVersion: number
  variants: Variant[]
  turnstileSiteKey: string | null
}

export async function catalog(): Promise<Storefront> {
  const response = await fetch('/api/storefront', { cache: 'no-store' })
  if (!response.ok) throw new Error('Katalog belum tersedia.')
  const data: Storefront = await response.json()
  if (!data.variants.length) throw new Error('Belum ada minuman yang tersedia.')
  return data
}

export function sizeName(variant: Variant) {
  if (variant.size === 'pending') return 'Ukuran menunggu konfirmasi'
  const label = { kecil: 'Kecil', medium: 'Medium', besar: 'Besar' }[variant.size]
  return label + ' · ' + variant.volumeMl + ' ml'
}
