export interface ProductInput {
  name: string
  slug: string
  displayOrder: number
  photoId: string | null
  published: boolean
  variants: (
    | { size: 'pending'; volumeMl: null; unitPriceIdr: null }
    | { size: 'kecil' | 'medium' | 'besar'; volumeMl: number; unitPriceIdr: number }
  )[]
}
export type Product = ProductInput & { id: string; version: number }

// Satu produk boleh terdiri dari beberapa ukuran pasti atau satu varian tertunda.
export function distinctSizes(items: ProductInput['variants']) {
  return (
    new Set(items.map((v) => v.size)).size === items.length &&
    (items.length === 1 || items.every((v) => v.size !== 'pending'))
  )
}
