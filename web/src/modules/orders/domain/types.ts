export interface Variant {
  id: string
  productId: string
  productName: string
  slug: string
  size: 'kecil' | 'medium' | 'besar' | 'pending'
  volumeMl: number | null
  unitPriceIdr: number | null
}

export interface Item {
  variantId: string
  qty: number
}

export interface OrderInput {
  items: Item[]
  purpose: 'biasa' | 'acara'
  delivery: 'ambil' | 'antar'
  neededOn: string
  notes: string
  catalogVersion: number
  policyVersion: number
}

export interface Quote {
  items: (Variant & { qty: number })[]
  totalCups: number
  mediumCups: number
  subtotalIdr: number | null
  warnings: string[]
}

export class OrderError extends Error {
  override name = 'OrderError'
}
