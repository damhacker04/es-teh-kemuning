import type { Outstanding, PaymentReader } from '../application/ports'
import { paymentBalance, type Balance } from '../domain/balance'

interface BalanceRow {
  finalAmountIdr: number | null
  netPaidIdr: number
  status: string
}

export class D1Payments implements PaymentReader {
  private readonly db: D1Database

  constructor(db: D1Database) {
    this.db = db
  }

  async balance(orderId: string): Promise<Balance | null> {
    const row = await this.db
      .prepare(
        `
      SELECT status, final_amount_idr AS finalAmountIdr, net_paid_idr AS netPaidIdr
      FROM order_balances WHERE order_id = ?
    `,
      )
      .bind(orderId)
      .first<BalanceRow>()
    if (!row) return null
    const billable = ['confirmed', 'preparing', 'ready', 'completed'].includes(row.status)
    return paymentBalance(row.finalAmountIdr, row.netPaidIdr, billable)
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
    if (!totals) throw new Error('Ringkasan tagihan tidak tersedia')
    return totals
  }
}
