import { normalizeOrder } from '../domain/cart'
import { quoteOrder } from '../domain/quote'
import { OrderError, type OrderInput } from '../domain/types'
import type { CreateResult, OrderWriter, PublishedCatalogReader } from './ports'

export interface SubmitDependencies {
  writer: OrderWriter
  catalog: PublishedCatalogReader
  todayWib: string
  fingerprint: (value: string) => Promise<string>
}

export async function submitOrder(
  input: OrderInput,
  requestKey: string,
  deps: SubmitDependencies,
  mode: 'submit' | 'recover' = 'submit',
): Promise<CreateResult> {
  const key = requestKey.trim().toLowerCase()
  if (!key) throw new OrderError('Kunci permintaan wajib diisi.')
  const order = normalizeOrder(input)
  const fingerprint = await deps.fingerprint(JSON.stringify(order))

  // Respons pertama bisa hilang sebelum pergantian hari atau perubahan harga.
  const previous = await deps.writer.findByKey(key)
  if (previous) {
    return previous.fingerprint === fingerprint
      ? { kind: 'replayed', reference: previous.reference }
      : { kind: 'keyConflict' }
  }

  // Pemeriksaan draf lama hanya boleh memulihkan bukti yang sudah tersimpan.
  // Tanpa bukti, minta persetujuan lagi dengan data katalog terkini.
  if (mode === 'recover') return { kind: 'catalogChanged' }
  const current = await deps.catalog.load()
  if (
    current.catalogVersion !== order.catalogVersion ||
    current.policyVersion !== order.policyVersion
  ) {
    return { kind: 'catalogChanged' }
  }
  const quote = quoteOrder(order, current.variants, deps.todayWib, current.policies)
  return deps.writer.createOnce(order, quote, key, fingerprint)
}
