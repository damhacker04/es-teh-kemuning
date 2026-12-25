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

export function clockWib(value: string) {
  return value.replace(':', '.')
}

export function whatsappURL(number: string | null, message = ''): string | null {
  if (!number || !/^62[1-9]\d{7,12}$/.test(number)) return null
  return 'https://wa.me/' + number + (message ? '?text=' + encodeURIComponent(message) : '')
}

function renderShop(data: Storefront) {
  function display(selector: string, text: string) {
    for (const node of document.querySelectorAll(selector)) node.textContent = text
  }
  display('[data-name]', data.name)
  display('[data-hours]', clockWib(data.opensAt) + '–' + clockWib(data.closesAt) + ' WIB')
  display('[data-cutoff]', clockWib(data.orderCutoff) + ' WIB')
  display(
    '[data-location]',
    data.location || 'Lokasi pengambilan dan pengantaran dikonfirmasi saat pemesanan.',
  )
  for (const node of document.querySelectorAll<HTMLElement>('[data-service]')) node.hidden = false
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-whatsapp]')) {
    const url = whatsappURL(data.whatsappNumber, link.dataset.whatsapp)
    link.hidden = !url
    link.href = url ?? '/kontak'
  }
}

export async function catalog(): Promise<Storefront> {
  const response = await fetch('/api/storefront', {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error('Katalog belum tersedia.')
  const data: Storefront = await response.json()
  renderShop(data)
  return data
}

export function photoURL(id: string) {
  return '/api/media/' + encodeURIComponent(id)
}

// API sudah mengurutkan produk dan ukuran. Gunakan satu pemetaan untuk
// pemilih rasa di Beranda dan formulir, termasuk produk yang baru terbit.
export function groupFlavors(variants: Variant[]) {
  const groups = new Map<
    string,
    { slug: string; productName: string; photoId?: string; variants: Variant[] }
  >()
  for (const item of variants) {
    const group = groups.get(item.slug)
    if (group) group.variants.push(item)
    else {
      const { slug, productName, photoId } = item
      groups.set(slug, { slug, productName, photoId, variants: [item] })
    }
  }
  return groups
}

const renderedFlavors = new Set([
  'original',
  'hijau',
  'original-kampul',
  'hijau-kampul',
  'leci',
  'apel',
  'jasmine',
  'blackcurrant',
])

// Hanya minta ilustrasi untuk rasa aktif. Jika WebP gagal, peramban
// kembali ke SVG di src dan CSS menampilkan kembali label kemasan.
export function setDrinkIllustration(image: HTMLImageElement, slug: string) {
  image.onerror = null
  if (renderedFlavors.has(slug) && 'srcset' in image) {
    image.onerror = () => {
      image.onerror = null
      image.removeAttribute('srcset')
    }
    image.srcset = '/brand/tea-' + slug + '.webp'
  } else image.removeAttribute('srcset')
  image.src = slug.startsWith('hijau') ? '/brand/hijau.svg' : '/brand/original.svg'
}

export function sizeName(variant: Variant) {
  if (variant.size === 'pending') return 'Ukuran menunggu konfirmasi'
  const label = { kecil: 'Kecil', medium: 'Medium', besar: 'Besar' }[variant.size]
  return label + ' · ' + variant.volumeMl + ' ml'
}
