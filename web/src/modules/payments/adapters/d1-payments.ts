import { audit, assertChanged } from '../../../server/infrastructure/writes'
import { MutationError } from '../../../shared/errors'
import type {
  Outstanding,
  PaymentEntry,
  PaymentLedger,
  PaymentOperation,
  PaymentOrder,
  PaymentReader,
} from '../application/ports'
import { paymentBalance, type Balance } from '../domain/balance'
import { acceptsReceipt, type PaymentTarget } from '../domain/ledger'

const entryColumns = `
  SELECT p.id,p.order_id AS orderId,p.order_version AS version,p.type,p.amount_idr AS amountIdr,
    p.merchant_reference AS merchantReference,p.related_payment_id AS relatedPaymentId,
    p.reason,p.actor_id AS actorId,p.paid_at AS paidAt,p.recorded_at AS recordedAt,
    p.refundable_idr AS refundableIdr
  FROM payment_ledger p`

const eventDescriptions = {
  deposit: 'Uang muka diterima',
  settlement: 'Pelunasan diterima',
  refund: 'Dana dikembalikan',
  adjustment: 'Koreksi pembayaran',
}

export class D1Payments implements PaymentReader, PaymentLedger {
  private readonly db: D1Database

  constructor(db: D1Database) {
    this.db = db
  }

  private orderQuery(orderId: string) {
    return this.db
      .prepare(
        `SELECT o.id AS orderId,o.reference,o.status,o.version,
      o.deposit_due_idr AS depositDueIdr,o.final_amount_idr AS finalAmountIdr,
      coalesce(sum(p.amount_idr),0) AS netPaidIdr,count(p.id) AS total
      FROM orders o LEFT JOIN payments p ON p.order_id=o.id WHERE o.id=? GROUP BY o.id`,
      )
      .bind(orderId)
  }

  order(orderId: string) {
    return this.orderQuery(orderId).first<PaymentOrder>()
  }

  async balance(orderId: string): Promise<Balance | null> {
    const row = await this.order(orderId)
    if (!row) return null
    return paymentBalance(row.finalAmountIdr, row.netPaidIdr, acceptsReceipt(row.status))
  }

  findOperation(key: string) {
    return this.db
      .prepare(entryColumns + ' WHERE p.operation_key=?')
      .bind(key)
      .first<PaymentEntry>()
  }

  target(orderId: string, paymentId: string) {
    return this.db
      .prepare(
        `
      SELECT t.type,t.paid_at AS paidAt,t.corrected_idr AS correctedIdr,
        coalesce(t.refundable_idr,r.refundable_idr) AS refundableIdr
      FROM payment_ledger t LEFT JOIN payment_ledger r ON t.related_payment_id=r.id
      WHERE t.order_id=? AND t.id=? AND t.type<>'adjustment'`,
      )
      .bind(orderId, paymentId)
      .first<PaymentTarget>()
  }

  async history(orderId: string, page: number, limit: number) {
    const [summary, entries] = await this.db.batch([
      this.orderQuery(orderId),
      this.db
        .prepare(
          entryColumns + ' WHERE p.order_id=? ORDER BY p.paid_at DESC,p.id DESC LIMIT ? OFFSET ?',
        )
        .bind(orderId, limit, (page - 1) * limit),
    ])
    const order = summary?.results[0] as (PaymentOrder & { total: number }) | undefined
    if (!order) throw new MutationError(404, 'Pesanan tidak ditemukan.')
    if (!entries) throw new Error('Riwayat pembayaran tidak tersedia.')
    return {
      ...order,
      ...paymentBalance(order.finalAmountIdr, order.netPaidIdr, acceptsReceipt(order.status)),
      page,
      limit,
      payments: entries.results as PaymentEntry[],
    }
  }

  async append({ orderId, key, actorId, input }: PaymentOperation) {
    const id = crypto.randomUUID()
    const version = input.version + 1
    try {
      await this.db.batch([
        this.db
          .prepare('UPDATE orders SET version=? WHERE id=? AND version=?')
          .bind(version, orderId, input.version),
        assertChanged(this.db),
        this.db
          .prepare(
            `INSERT INTO payments (id,order_id,operation_key,order_version,type,amount_idr,
          merchant_reference,related_payment_id,reason,actor_id,paid_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(
            id,
            orderId,
            key,
            version,
            input.type,
            input.amountIdr,
            input.merchantReference ?? null,
            input.relatedPaymentId ?? null,
            input.reason ?? null,
            actorId,
            input.paidAt,
          ),
        this.db
          .prepare(
            `INSERT INTO order_events(id,order_id,version,status,actor_id,reason)
          SELECT ?,id,version,status,?,? FROM orders WHERE id=?`,
          )
          .bind(crypto.randomUUID(), actorId, eventDescriptions[input.type], orderId),
        audit(this.db, actorId, 'payment.' + input.type, 'payment', id),
      ])
      return id
    } catch (error) {
      const message = error instanceof Error ? error.message + ' ' + String(error.cause) : ''
      if (/merchant_reference|payment_reference_normalized/.test(message)) {
        throw new MutationError(
          409,
          'Referensi merchant sudah tercatat. Periksa riwayat pembayaran.',
        )
      }
      if (message.includes('PAYMENT_LIMIT'))
        throw new MutationError(422, 'Periksa dana dan transaksi terkait.')
      throw error
    }
  }

  async outstanding(): Promise<Outstanding> {
    const totals = await this.db
      .prepare(
        `
      SELECT count(*) AS openOrders, coalesce(sum(balance_idr), 0) AS outstandingIdr
      FROM order_balances
      WHERE status IN ('confirmed', 'preparing', 'ready', 'completed') AND balance_idr > 0
    `,
      )
      .first<Outstanding>()
    if (!totals || !Number.isSafeInteger(totals.outstandingIdr))
      throw new Error('Ringkasan tagihan tidak tersedia')
    return totals
  }
}
