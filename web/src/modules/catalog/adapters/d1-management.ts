import { productInput, type Product, type ProductInput } from '../../../contracts/management'
import { MutationError } from '../../../shared/errors'
import { commitChange } from './management-batch'
import type { CatalogEditor } from '../application/manage'

type ProductRow = Omit<Product, 'variants' | 'published' | 'pricesPaused'> & {
  variantsJson: string
  published: number
  pricesPaused: number
}

export class D1Management implements CatalogEditor {
  constructor(private readonly db: D1Database) {}

  async products(id?: string): Promise<Product[]> {
    const { results } = await this.db
      .prepare(
        `
      SELECT p.id,p.version,p.name,p.slug,p.display_order AS displayOrder,p.photo_id AS photoId,
             p.published_at IS NOT NULL AS published,p.prices_paused AS pricesPaused,
             (SELECT json_group_array(json_object('size',v.size,'volumeMl',v.volume_ml,'unitPriceIdr',v.unit_price_idr))
              FROM product_variants v WHERE v.product_id=p.id AND v.archived_at IS NULL
                AND (p.prices_paused=0 OR v.size<>'pending')) AS variantsJson
      FROM products p WHERE p.archived_at IS NULL AND (?1 IS NULL OR p.id=?1)
      ORDER BY p.display_order,p.id
    `,
      )
      .bind(id ?? null)
      .all<ProductRow>()
    return results.map(({ id, version, published, pricesPaused, variantsJson, ...fields }) => ({
      id,
      version,
      ...productInput.parse({
        ...fields,
        published: !!published,
        ...(pricesPaused ? { pricesPaused: true } : {}),
        variants: JSON.parse(variantsJson),
      }),
    }))
  }

  async product(id: string) {
    const [product] = await this.products(id)
    if (!product) throw new MutationError(404, 'Produk tidak ditemukan.')
    return product
  }

  // ID varian tetap stabil untuk ukuran yang masih dijual. Ukuran yang dicabut
  // diarsipkan, sementara order_items mempertahankan harga dan volume saat dipesan.
  private variants(id: string, items: ProductInput['variants']) {
    const archive = this.db
      .prepare(
        `
      UPDATE product_variants SET archived_at=unixepoch()
      WHERE product_id=? AND archived_at IS NULL AND size NOT IN (SELECT value FROM json_each(?))
    `,
      )
      .bind(id, JSON.stringify(items.map((v) => v.size)))
    const upsert = this.db.prepare(`
      INSERT INTO product_variants(id,product_id,size,volume_ml,unit_price_idr)
      VALUES (?,?,?,?,?)
      ON CONFLICT(product_id,size) WHERE archived_at IS NULL DO UPDATE
      SET volume_ml=excluded.volume_ml,unit_price_idr=excluded.unit_price_idr
    `)
    return [
      archive,
      ...items.map((v) => upsert.bind(crypto.randomUUID(), id, v.size, v.volumeMl, v.unitPriceIdr)),
    ]
  }

  saveProduct(actorId: string, value: ProductInput, previous?: Product) {
    const id = previous?.id ?? crypto.randomUUID()
    const version = previous?.version ?? 0
    const args = [
      value.name,
      value.slug,
      value.displayOrder,
      value.photoId,
      Number(!!value.pricesPaused),
      Number(value.published),
      id,
    ]
    const statement = previous
      ? this.db
          .prepare(
            `
          UPDATE products SET name=?,slug=?,display_order=?,photo_id=?,prices_paused=?,
            published_at=CASE WHEN ? THEN coalesce(published_at,unixepoch()) END,version=version+1
          WHERE id=? AND version=? AND archived_at IS NULL
        `,
          )
          .bind(...args, version)
      : this.db
          .prepare(
            `
          INSERT INTO products(name,slug,display_order,photo_id,prices_paused,published_at,id)
          VALUES(?,?,?,?,?,CASE WHEN ? THEN unixepoch() END,?)
        `,
          )
          .bind(...args)
    return commitChange(
      this.db,
      {
        actorId,
        entity: 'product',
        action: previous ? 'update' : 'create',
        id,
        version: version + 1,
        refreshCatalog: value.published || !!previous?.published,
      },
      statement,
      this.variants(
        id,
        value.pricesPaused
          ? [...value.variants, { size: 'pending', volumeMl: null, unitPriceIdr: null }]
          : value.variants,
      ),
    )
  }

  archiveProduct(actorId: string, product: Product) {
    const { id, version, published } = product
    const statement = this.db
      .prepare(
        `
      UPDATE products SET archived_at=unixepoch(),photo_id=NULL,version=version+1
      WHERE id=? AND version=? AND archived_at IS NULL
    `,
      )
      .bind(id, version)
    const children = this.db
      .prepare(
        'UPDATE product_variants SET archived_at=unixepoch() WHERE product_id=? AND archived_at IS NULL',
      )
      .bind(id)
    return commitChange(
      this.db,
      {
        actorId,
        entity: 'product',
        action: 'archive',
        id,
        version: version + 1,
        refreshCatalog: published,
      },
      statement,
      [children],
    )
  }
}
