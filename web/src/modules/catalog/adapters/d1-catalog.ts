import type { PublishedCatalog, PublishedCatalogReader } from '../../orders/application/ports'
import type { Variant } from '../../orders/domain/types'
import { businessPolicy } from '../../../contracts/management'

// LEFT JOIN tetap mengembalikan revisi ketika semua produk sedang diarsipkan.
type CatalogRow = Pick<PublishedCatalog, 'catalogVersion' | 'policyVersion'> & {
  policiesJson: string
  photo: string | null
} & (Variant | { id: null })

export class D1Catalog implements PublishedCatalogReader {
  private readonly db: D1Database

  constructor(db: D1Database) {
    this.db = db
  }

  async load(): Promise<PublishedCatalog> {
    // Satu kueri agar revisi dan harga berasal dari snapshot yang sama.
    const { results } = await this.db
      .prepare(
        `
      SELECT s.catalog_version AS catalogVersion, s.policy_version AS policyVersion,
             s.policies_json AS policiesJson, m.id AS photo,
             v.id, p.id AS productId, p.name AS productName, p.slug, v.size,
             v.volume_ml AS volumeMl, v.unit_price_idr AS unitPriceIdr
      FROM site_settings s
      LEFT JOIN products p ON p.published_at <= unixepoch() AND p.archived_at IS NULL
      LEFT JOIN product_variants v ON v.product_id = p.id AND v.archived_at IS NULL
           AND (p.prices_paused = 0 OR v.size = 'pending')
      LEFT JOIN media m ON m.id=p.photo_id AND m.archived_at IS NULL
      WHERE s.id = 'public'
      ORDER BY p.display_order, p.id, v.volume_ml, v.id
    `,
      )
      .all<CatalogRow>()
    const current = results[0]
    if (!current) throw new Error('Pengaturan toko belum tersedia')

    const variants: Variant[] = []
    for (const row of results) {
      if (row.id === null) continue
      const { id, productId, productName, slug, size, volumeMl, unitPriceIdr } = row
      variants.push({
        id,
        productId,
        productName,
        slug,
        size,
        volumeMl,
        unitPriceIdr,
        ...(row.photo ? { photoId: row.photo } : {}),
      })
    }
    return {
      catalogVersion: current.catalogVersion,
      policyVersion: current.policyVersion,
      policies: businessPolicy.parse(JSON.parse(current.policiesJson)),
      variants,
    }
  }
}
