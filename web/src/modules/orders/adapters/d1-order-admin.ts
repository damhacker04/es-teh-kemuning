import { assertChanged, audit } from '../../../server/infrastructure/writes'
import { businessPolicy } from '../../../contracts/management'
import type { Header, OrderDetail, OrderManagement, Transition } from '../application/manage'
import type { Agreement } from '../domain/confirmation'
import { defaultPolicies } from '../domain/types'
import { D1Orders } from './d1-orders'

type OrderRecord = Omit<OrderDetail, 'policies' | 'items' | 'history'> & { snapshot: string | null }

export class D1OrderAdmin implements OrderManagement {
  constructor(private readonly db: D1Database) {}

  writerFor(actorId: string) {
    return new D1Orders(this.db, actorId)
  }

  async created(reference: string) {
    const row = await this.db
      .prepare(
        `
      SELECT id, reference, version, status FROM orders WHERE reference=? AND source='admin'
    `,
      )
      .bind(reference)
      .first<Header>()
    if (!row) throw new Error('Permintaan belum ditemukan')
    return row
  }

  async detail(id: string): Promise<OrderDetail | null> {
    const [header, lines, events] = await this.db.batch([
      this.db
        .prepare(
          `
        SELECT o.id, o.reference, o.status, o.version, o.source, o.purpose, o.delivery,
          o.needed_on AS neededOn, coalesce(o.requested_needed_on,o.needed_on) AS requestedNeededOn,
          o.manual_channel AS manualChannel, o.needed_time AS neededTime, o.requested_needed_time AS requestedNeededTime,
          coalesce(o.notes,'') AS notes, o.policy_version AS policyVersion, o.catalog_version AS catalogVersion,
          o.policy_snapshot AS snapshot, o.shipping_idr AS shippingIdr, o.adjustment_idr AS adjustmentIdr,
          o.adjustment_reason AS adjustmentReason, o.final_amount_idr AS finalAmountIdr,
          o.deposit_due_idr AS depositDueIdr, o.deposit_basis AS depositBasis, o.created_at AS createdAt,
          o.completed_at AS completedAt, b.net_paid_idr AS netPaidIdr, b.balance_idr AS balanceIdr,
          b.payment_status AS paymentStatus
        FROM orders o JOIN order_balances b ON b.order_id=o.id WHERE o.id=?
      `,
        )
        .bind(id),
      this.db
        .prepare(
          `
        SELECT id, variant_id AS variantId, product_name AS productName, size, volume_ml AS volumeMl,
          unit_price_idr AS unitPriceIdr, qty, resolved_size AS resolvedSize,
          resolved_unit_price_idr AS resolvedUnitPriceIdr
        FROM order_items WHERE order_id=? ORDER BY variant_id
      `,
        )
        .bind(id),
      this.db
        .prepare(
          `
        SELECT e.version,e.status,e.reason,e.created_at AS createdAt,a.display_name AS actor
        FROM order_events e LEFT JOIN admins a ON a.id=e.actor_id
        WHERE e.order_id=? ORDER BY e.version DESC
      `,
        )
        .bind(id),
    ])
    if (!header || !lines || !events) throw new Error('Data pesanan tidak lengkap.')
    const record = header.results[0] as OrderRecord | undefined
    if (!record) return null
    const { snapshot, ...order } = record
    const policies = snapshot ? businessPolicy.parse(JSON.parse(snapshot)) : defaultPolicies
    return {
      ...order,
      policies,
      items: lines.results as OrderDetail['items'],
      history: events.results as OrderDetail['history'],
    }
  }

  private async commit(
    current: Header,
    status: Header['status'],
    reason: string | null,
    actorId: string,
    writes: D1PreparedStatement[],
  ): Promise<Header> {
    const version = current.version + 1
    await this.db.batch([
      ...writes,
      assertChanged(this.db),
      this.db
        .prepare(
          `
        INSERT INTO order_events (id,order_id,version,status,actor_id,reason) VALUES (?,?,?,?,?,?)
      `,
        )
        .bind(crypto.randomUUID(), current.id, version, status, actorId, reason),
      audit(this.db, actorId, 'order.' + status, 'order', current.id),
    ])
    return { id: current.id, reference: current.reference, status, version }
  }

  async confirm(current: Header, terms: Agreement, actorId: string) {
    const writes: D1PreparedStatement[] = []
    if (terms.resolutions.length) {
      writes.push(
        this.db
          .prepare(
            `
        UPDATE order_items SET resolved_size = r.value->>'$.size',
          resolved_unit_price_idr = r.value->>'$.unitPriceIdr'
        FROM json_each(?) r WHERE order_items.id=r.value->>'$.itemId'
          AND order_id=? AND size='pending'
          AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status='requested' AND version=?)
      `,
          )
          .bind(JSON.stringify(terms.resolutions), current.id, current.id, current.version),
      )
    }
    writes.push(
      this.db
        .prepare(
          `
      UPDATE orders SET version=?,status='confirmed',needed_on=?,needed_time=?,shipping_idr=?,adjustment_idr=?,
        adjustment_reason=?,final_amount_idr=?,deposit_due_idr=?,deposit_basis=?
      WHERE id=? AND status='requested' AND version=?
    `,
        )
        .bind(
          current.version + 1,
          terms.neededOn,
          terms.neededTime,
          terms.shippingIdr,
          terms.adjustmentIdr,
          terms.adjustmentReason,
          terms.finalAmountIdr,
          terms.depositDueIdr,
          terms.depositBasis,
          current.id,
          current.version,
        ),
    )
    return this.commit(current, 'confirmed', null, actorId, writes)
  }

  async transition(
    current: Header,
    status: Transition['status'],
    reason: string | null,
    actorId: string,
  ) {
    const change = this.db
      .prepare(
        `
      UPDATE orders SET version=?,status=?,completed_at=CASE WHEN ?='completed' THEN unixepoch() ELSE NULL END
      WHERE id=? AND version=? AND status=?
    `,
      )
      .bind(current.version + 1, status, status, current.id, current.version, current.status)
    return this.commit(current, status, reason, actorId, [change])
  }
}
