import { MutationError } from '../../../shared/errors'
import type { Product, ProductInput } from '../domain/product'

export interface Revision {
  id: string
  version: number
}
export interface CatalogEditor {
  product(id: string): Promise<Product>
  saveProduct(actor: string, input: ProductInput, previous?: Product): Promise<Revision>
  archiveProduct(actor: string, previous: Product): Promise<Revision>
}

// Tolak edit yang sudah kedaluwarsa saat dibaca. Penyimpanan tetap wajib
// memeriksa versi di transaksi supaya dua penulis tidak dapat saling menimpa.
export function checkVersion(current: { version: number }, version: number) {
  if (current.version !== version)
    throw new MutationError(409, 'Data telah berubah. Muat ulang halaman.')
}

export async function editProduct(
  editor: CatalogEditor,
  actor: string,
  id: string,
  patch: Partial<ProductInput> & { version: number },
) {
  const current = await editor.product(id)
  checkVersion(current, patch.version)
  const next = { ...current, ...patch }
  if (next.slug !== current.slug)
    throw new MutationError(422, 'Alamat produk tidak dapat diubah setelah disimpan.')
  if (next.pricesPaused && next.variants[0]?.size === 'pending')
    throw new MutationError(422, 'Harga yang belum diisi tidak dapat dijeda.')
  return editor.saveProduct(actor, next, current)
}

export async function archiveProduct(
  editor: CatalogEditor,
  actor: string,
  id: string,
  version: number,
) {
  const current = await editor.product(id)
  checkVersion(current, version)
  return editor.archiveProduct(actor, current)
}
