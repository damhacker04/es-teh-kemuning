import type { PublishedCatalogReader } from '../../orders/application/ports'

export interface PublicContent {
  name: string
  whatsappNumber: string | null
  promotions: { title: string; description: string }[]
}

export interface ContentReader {
  published(): Promise<PublicContent>
}

export async function storefront(catalog: PublishedCatalogReader, content: ContentReader) {
  const [menu, details] = await Promise.all([catalog.load(), content.published()])
  return { ...details, ...menu }
}
