import type { PublishedCatalogReader } from '../../orders/application/ports'

export interface PublicContent {
  catalogVersion: number
  policyVersion: number
  name: string
  whatsappNumber: string | null
  opensAt: string
  closesAt: string
  orderCutoff: string
  location: string | null
  faq: { question: string; answer: string; pending: boolean }[]
  promotions: { title: string; description: string; photoId: string | null }[]
}

export interface ContentReader {
  published(): Promise<PublicContent>
}

export async function storefront(catalog: PublishedCatalogReader, content: ContentReader) {
  // Jangan gabungkan harga lama dengan FAQ baru bila terjadi publikasi di tengah pembacaan.
  for (let attempt = 0; attempt < 2; attempt++) {
    const [menu, details] = await Promise.all([catalog.load(), content.published()])
    if (
      menu.catalogVersion === details.catalogVersion &&
      menu.policyVersion === details.policyVersion
    ) {
      return { ...details, ...menu }
    }
  }
  throw new Error('Revisi toko sedang diperbarui')
}
