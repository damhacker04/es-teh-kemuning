import type { BusinessPolicies, Variant } from '../../modules/orders/domain/types'

export interface Storefront {
  name: string
  whatsappNumber: string | null
  catalogVersion: number
  policyVersion: number
  variants: Variant[]
  policies: BusinessPolicies
  opensAt: string
  closesAt: string
  orderCutoff: string
  location: string | null
  faq: { question: string; answer: string; pending: boolean }[]
  promotions: { title: string; description: string; photoId: string | null }[]
  turnstileSiteKey: string | null
}

export async function catalog(): Promise<Storefront> {
  const response = await fetch('/api/storefront', { cache: 'no-store' })
  if (!response.ok) throw new Error('Katalog belum tersedia.')
  const data: Storefront = await response.json()
  const name = document.getElementById('shop-name')
  const title = document.getElementById('brand-name')
  const hours = document.getElementById('shop-hours')
  if (name) name.textContent = data.name
  if (title) title.textContent = data.name
  if (hours)
    hours.textContent = 'Stand buka setiap hari · ' + data.opensAt + '–' + data.closesAt + ' WIB'
  return data
}

export function photoURL(id: string) {
  return '/api/media/' + encodeURIComponent(id)
}

export function sizeName(variant: Variant) {
  if (variant.size === 'pending') return 'Ukuran menunggu konfirmasi'
  const label = { kecil: 'Kecil', medium: 'Medium', besar: 'Besar' }[variant.size]
  return label + ' · ' + variant.volumeMl + ' ml'
}
