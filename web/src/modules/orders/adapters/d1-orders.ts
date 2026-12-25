import type { CreateResult, OrderWriter } from '../application/ports'
import type { OrderInput, Quote } from '../domain/types'

// Kode untuk dicocokkan lewat chat, bukan kredensial untuk membaca pesanan.
function newReference(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return 'D17-' + Array.from(bytes, (byte) => alphabet.charAt(byte % alphabet.length)).join('')
}

export class D1Orders implements OrderWriter {
  private readonly db: D1Database

  constructor(db: D1Database) {
    this.db = db
  }

  findByKey(key: string): Promise<{ reference: string; fingerprint: string } | null> {
    return this.db
      .prepare(
        'SELECT reference, request_fingerprint AS fingerprint FROM orders WHERE idempotency_key = ?',
      )
      .bind(key)
      .first<{ reference: string; fingerprint: string }>()
  }

  async createOnce(
    input: OrderInput,
    quote: Quote,
    key: string,
    fingerprint: string,
  ): Promise<CreateResult> {
    if (quote.items.length === 0) throw new Error('Pesanan tanpa item')
    for (let attempt = 1; ; attempt++) {
      const id = crypto.randomUUID()
      const reference = newReference()
      const header = this.db
        .prepare(
          `
        INSERT INTO orders (
          id, reference, idempotency_key, request_fingerprint, catalog_version,
          policy_version, purpose, delivery, needed_on, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .bind(
          id,
          reference,
          key,
          fingerprint,
          input.catalogVersion,
          input.policyVersion,
          input.purpose,
          input.delivery,
          input.neededOn,
          input.notes,
        )
      const itemInsert = this.db.prepare(`
        INSERT INTO order_items (
          id, order_id, variant_id, product_name, size, volume_ml, unit_price_idr, qty
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      const items = quote.items.map((item) =>
        itemInsert.bind(
          crypto.randomUUID(),
          id,
          item.id,
          item.productName,
          item.size,
          item.volumeMl,
          item.unitPriceIdr,
          item.qty,
        ),
      )
      const event = this.db
        .prepare(
          `
        INSERT INTO order_events (id, order_id, version, status) VALUES (?, ?, 1, 'requested')
      `,
        )
        .bind(crypto.randomUUID(), id)

      try {
        // Trigger D1 memeriksa revisi dan varian di dalam transaksi atomik ini.
        await this.db.batch([header, ...items, event])
        return { kind: 'created', reference }
      } catch (error) {
        // Permintaan lain bisa sudah menang, bahkan jika revisi sekarang berbeda.
        const previous = await this.findByKey(key)
        if (previous) {
          return previous.fingerprint === fingerprint
            ? { kind: 'replayed', reference: previous.reference }
            : { kind: 'keyConflict' }
        }
        if (!(error instanceof Error)) throw error
        const message = error.message + ' ' + String(error.cause)
        if (message.includes('STALE_ORDER_CATALOG')) return { kind: 'catalogChanged' }
        // Hanya tabrakan kode acak yang perlu mencoba ulang dengan kode baru.
        if (attempt >= 3 || !message.includes('UNIQUE constraint failed: orders.reference')) {
          throw error
        }
      }
    }
  }
}
