import { audit, assertChanged } from '../../../server/infrastructure/writes'
import { MutationError } from '../../../shared/errors'
import { wibDay } from '../../../shared/wib'
import type {
  Outstanding,
  PaymentEntry,
  PaymentHistory,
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
    p.refundable_idr AS refundableIdr,p.corrected_idr AS correctedIdr,
    original.merchant_reference AS relatedReference,
    CASE WHEN p.type='refund' THEN original.refundable_idr ELSE p.refundable_idr END AS availableIdr
  FROM payment_ledger p LEFT JOIN payment_ledger original
    ON original.id=p.related_payment_id AND original.order_id=p.order_id`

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

  private orderQuery(orderId: string, monthWib: string | null = null) {
    return this.db
      .prepare(
        `SELECT o.id AS orderId,o.reference,o.status,o.version,
      o.deposit_due_idr AS depositDueIdr,o.final_amount_idr AS finalAmountIdr,
      coalesce(sum(p.amount_idr),0) AS netPaidIdr,count(p.id) AS total,
      count(*) FILTER (WHERE p.type IN ('deposit','settlement')) AS receivedCount,
      coalesce(sum(p.amount_idr) FILTER (WHERE ?2 IS NOT NULL
        AND strftime('%Y-%m',p.paid_at,'unixepoch','+7 hours')=?2),0) AS monthNetIdr
      FROM orders o LEFT JOIN payments p ON p.order_id=o.id WHERE o.id=?1 GROUP BY o.id`,
      )
      .bind(orderId, monthWib)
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

  async history(
    orderId: string,
    page: number,
    limit: number,
    monthWib = wibDay(new Date()).date.slice(0, 7),
  ): Promise<PaymentHistory> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthWib)) throw new RangeError('Bulan WIB tidak valid')
    // Ringkasan meliputi seluruh pesanan, termasuk mutasi di halaman lain.
    const [summary, entries] = await this.db.batch([
      this.orderQuery(orderId, monthWib),
      this.db
        .prepare(
          entryColumns + ' WHERE p.order_id=? ORDER BY p.paid_at DESC,p.id DESC LIMIT ? OFFSET ?',
        )
        .bind(orderId, limit, (page - 1) * limit),
    ])
    type Summary = PaymentOrder & Pick<PaymentHistory, 'total' | 'receivedCount' | 'monthNetIdr'>
    const order = summary?.results[0] as Summary | undefined
    if (!order) throw new MutationError(404, 'Pesanan tidak ditemukan.')
    if (!entries) throw new Error('Riwayat pembayaran tidak tersedia.')
    const payments = entries.results as PaymentEntry[]
    if (
      !Number.isSafeInteger(order.monthNetIdr) ||
      payments.some((payment) =>
        [payment.amountIdr, payment.correctedIdr, payment.refundableIdr, payment.availableIdr].some(
          (amount) => amount !== null && !Number.isSafeInteger(amount),
        ),
      )
    )
      throw new Error('Nominal riwayat pembayaran melampaui presisi.')
    return {
      ...order,
      ...paymentBalance(order.finalAmountIdr, order.netPaidIdr, acceptsReceipt(order.status)),
      page,
      limit,
      monthWib,
      payments,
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
