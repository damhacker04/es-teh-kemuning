import type { BusinessPolicies, OrderInput, Quote, Variant } from '../domain/types'

export interface PublishedCatalog {
  catalogVersion: number
  policyVersion: number
  variants: readonly Variant[]
  policies?: BusinessPolicies
}

export interface PublishedCatalogReader {
  load(): Promise<PublishedCatalog>
}

export type CreateResult =
  | { kind: 'created' | 'replayed'; reference: string }
  | { kind: 'catalogChanged' }
  | { kind: 'keyConflict' }

export interface OrderWriter {
  findByKey(key: string): Promise<{ reference: string; fingerprint: string } | null>
  // Periksa kembali revisi dan kunci dalam transaksi penyimpanan yang sama.
  createOnce(
    input: OrderInput,
    quote: Quote,
    key: string,
    fingerprint: string,
  ): Promise<CreateResult>
}
