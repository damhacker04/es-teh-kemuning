import { MutationError } from '../../../shared/errors'
import { assertChanged, audit } from '../../../server/infrastructure/writes'

export interface Change {
  actorId: string
  action: 'create' | 'update' | 'archive' | 'changeContact'
  entity: 'product' | 'promotion' | 'settings' | 'policies'
  id: string
  version: number
  refreshCatalog: boolean
}

// Tambah revisi publik hanya jika perubahan dapat terlihat oleh pelanggan.
// Pertama kunci versi entitas, baru ubah baris turunannya dan catat pelaku.
export async function commitChange(
  db: D1Database,
  change: Change,
  first: D1PreparedStatement,
  children: D1PreparedStatement[] = [],
) {
  const { actorId, action, entity, id, version } = change
  const statements = [first, assertChanged(db), ...children]
  if (change.refreshCatalog) {
    statements.push(
      db.prepare("UPDATE site_settings SET catalog_version=catalog_version+1 WHERE id='public'"),
      assertChanged(db),
    )
  }
  statements.push(audit(db, actorId, action, entity, id))
  try {
    await db.batch(statements)
    return { id, version }
  } catch (error) {
    const reason = error instanceof Error ? error.message + ' ' + String(error.cause) : ''
    if (reason.includes('UNAVAILABLE_PHOTO'))
      throw new MutationError(422, 'Foto tidak tersedia. Pilih foto lain.')
    if (reason.includes('UNIQUE constraint failed: products.slug'))
      throw new MutationError(409, 'Alamat produk sudah digunakan.')
    throw error
  }
}
