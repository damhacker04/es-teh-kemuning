import type { CreateResult, OrderWriter } from '../application/ports'
import type { OrderInput, Quote } from '../domain/types'
import { audit } from '../../../server/infrastructure/writes'

interface OrderSummary extends Pick<OrderInput, 'neededOn' | 'purpose' | 'delivery'> {
  totalCups: number
  mediumCups: number
  pendingCups: number
  subtotalIdr: number | null
}

// Kode untuk dicocokkan lewat chat, bukan kredensial untuk membaca pesanan.
function newReference(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return 'D17-' + Array.from(bytes, (byte) => alphabet.charAt(byte % alphabet.length)).join('')
}

export class D1Orders implements OrderWriter {
  private readonly db: D1Database

  constructor(
    db: D1Database,
    private readonly actorId?: string,
  ) {
    this.db = db
  }

  private scopedKey(key: string) {
    return this.actorId ? `admin:${this.actorId}:${key}` : key
  }

  // Ringkasan hanya untuk respons pengiriman, tanpa endpoint pembacaan lewat kode.
  async summary(reference: string): Promise<OrderSummary> {
    const summary = await this.db
      .prepare(
        `
      SELECT coalesce(o.requested_needed_on, o.needed_on) AS neededOn, o.purpose, o.delivery,
             sum(i.qty) AS totalCups,
             sum(CASE WHEN i.size = 'medium' THEN i.qty ELSE 0 END) AS mediumCups,
             sum(CASE WHEN i.size = 'pending' THEN i.qty ELSE 0 END) AS pendingCups,
             sum(i.qty * i.unit_price_idr) AS subtotalIdr
      FROM orders o JOIN order_items i ON i.order_id = o.id
      WHERE o.reference = ? AND o.source = 'web' GROUP BY o.id
    `,
      )
      .bind(reference)
      .first<OrderSummary>()
    if (!summary) throw new Error('Ringkasan tidak tersedia')
    return summary
  }

  findByKey(key: string): Promise<{ reference: string; fingerprint: string } | null> {
    // Versi awal menyimpan UUID web tanpa normalisasi huruf besar/kecil.
    // Untuk admin, pertahankan kepekaan huruf pada ID akun dalam kunci.
    const select = 'SELECT reference, request_fingerprint AS fingerprint FROM orders '
    return this.db
      .prepare(
        select +
          (this.actorId
            ? "WHERE source = 'admin' AND idempotency_key = ?"
            : "WHERE source = 'web' AND idempotency_key = ? COLLATE NOCASE ORDER BY created_at, rowid LIMIT 1"),
      )
      .bind(this.scopedKey(key))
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
          policy_version, purpose, delivery, needed_on, notes, source, requested_needed_on,
          manual_channel, needed_time, requested_needed_time, policy_snapshot
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT policies_json FROM site_settings WHERE id = 'public'))
      `,
        )
        .bind(
          id,
          reference,
          this.scopedKey(key),
          fingerprint,
          input.catalogVersion,
          input.policyVersion,
          input.purpose,
          input.delivery,
          input.neededOn,
          input.notes,
          this.actorId ? 'admin' : 'web',
          input.neededOn,
          this.actorId ? (input.manualChannel ?? null) : null,
          this.actorId ? (input.neededTime ?? null) : null,
          this.actorId ? (input.neededTime ?? null) : null,
        )
      // JSON terikat memungkinkan seluruh baris masuk dalam satu pernyataan D1.
      const items = this.db
        .prepare(
          `
        INSERT INTO order_items (
          id, order_id, variant_id, product_name, size, volume_ml, unit_price_idr, qty
        ) SELECT value->>'$.lineId', ?, value->>'$.id', value->>'$.productName',
          value->>'$.size', value->>'$.volumeMl', value->>'$.unitPriceIdr', value->>'$.qty'
          FROM json_each(?)
      `,
        )
        .bind(
          id,
          JSON.stringify(quote.items.map((item) => ({ ...item, lineId: crypto.randomUUID() }))),
        )
      const event = this.db
        .prepare(
          `
        INSERT INTO order_events (id, order_id, version, status, actor_id) VALUES (?, ?, 1, 'requested', ?)
      `,
        )
        .bind(crypto.randomUUID(), id, this.actorId ?? null)

      try {
        // Trigger D1 memeriksa revisi dan varian di dalam transaksi atomik ini.
        const batch = [header, items, event]
        if (this.actorId) batch.push(audit(this.db, this.actorId, 'order.create', 'order', id))
        await this.db.batch(batch)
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
