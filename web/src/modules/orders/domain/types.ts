export interface BusinessPolicies {
  minimumMedium: number
  depositPercent: number
  settlementDaysBefore: number
  leadDaysFor50: number
  leadDays51To200: number | null
  leadDaysOver200: number
  specialPriceAboveMedium: number
}

// Revisi awal untuk pratinjau lokal dan permintaan lama sebelum migrasi snapshot.
export const defaultPolicies: BusinessPolicies = {
  minimumMedium: 50,
  depositPercent: 50,
  settlementDaysBefore: 1,
  leadDaysFor50: 1,
  leadDays51To200: null,
  leadDaysOver200: 7,
  specialPriceAboveMedium: 200,
}

export interface Variant {
  id: string
  productId: string
  productName: string
  slug: string
  photoId?: string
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
  neededTime?: string | null
  manualChannel?: 'whatsapp' | 'stand'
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

export const timeWib = /^(?:[01]\d|2[0-3]):[0-5]\d$/
