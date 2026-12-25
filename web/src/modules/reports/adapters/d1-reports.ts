import type {
  BalanceKind,
  MonthlyReport,
  ReportReader,
  SaleRow,
  CashRow,
  BalanceRow,
  SalesTotal,
  CashTotal,
  BalanceTotal,
} from '../application/ports'

// Batas eksklusif bulan berikutnya. SQLite tetap dapat memakai indeks waktu UTC.
function range(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError('Bulan WIB tidak valid')
  const start = Date.parse(month + '-01T00:00:00Z')
  const next = new Date(start)
  next.setUTCMonth(next.getUTCMonth() + 1)
  return [start / 1000 - 7 * 3600, next.getTime() / 1000 - 7 * 3600] as const
}

const salePeriod = " FROM orders WHERE status='completed' AND completed_at>=? AND completed_at<?"
const cashPeriod = ' FROM payments p WHERE p.paid_at>=? AND p.paid_at<?'
const salesTotal =
  'SELECT count(*) AS completedOrders,coalesce(sum(final_amount_idr),0) AS salesIdr' + salePeriod
const cashTotal = `SELECT coalesce(sum(CASE WHEN p.type IN ('deposit','settlement') THEN p.amount_idr END),0) AS receivedIdr,
  coalesce(sum(CASE WHEN p.type='refund' THEN p.amount_idr END),0) AS refundsIdr,
  coalesce(sum(CASE WHEN p.type='adjustment' THEN p.amount_idr END),0) AS adjustmentsIdr,
  coalesce(sum(p.amount_idr),0) AS netCashIdr`
const reconciliation = `WITH balances AS (
  SELECT b.*,CASE WHEN b.status='cancelled' AND b.net_paid_idr<>0 THEN 'cancelled'
         WHEN b.balance_idr>0 THEN 'due' WHEN b.balance_idr<0 THEN 'overpaid' END AS kind
  FROM order_balances b
)`

function checked<T extends object>(result: T | null) {
  if (
    !result ||
    Object.values(result).some((v) => typeof v === 'number' && !Number.isSafeInteger(v))
  ) {
    throw new Error('Ringkasan keuangan tidak tersedia atau melampaui presisi.')
  }
  return result
}

export class D1Reports implements ReportReader {
  constructor(private readonly db: D1Database) {}

  async monthly(monthWib: string): Promise<MonthlyReport> {
    const period = range(monthWib)
    const summary = await this.db
      .prepare(
        `SELECT ? AS monthWib, s.*, c.* FROM (${salesTotal}) s CROSS JOIN (${cashTotal + cashPeriod}) c`,
      )
      .bind(monthWib, ...period, ...period)
      .first<MonthlyReport>()
    return checked(summary)
  }

  private async paginated<T extends object, Row>(
    totals: D1PreparedStatement,
    details: D1PreparedStatement,
    page: number,
    limit: number,
  ) {
    // Ringkasan dan rincian dari snapshot yang sama meski kas sedang berubah.
    const [summary, entries] = await this.db.batch([totals, details])
    const info = checked(summary?.results[0] as T | null)
    if (!entries) throw new Error('Rincian laporan tidak tersedia.')
    return { ...info, page, limit, rows: entries.results as Row[] }
  }

  async sales(monthWib: string, page: number, limit: number) {
    const period = range(monthWib)
    const data = await this.paginated<SalesTotal, SaleRow>(
      this.db.prepare(salesTotal).bind(...period),
      this.db
        .prepare(
          `SELECT id AS orderId,reference,completed_at AS completedAt,final_amount_idr AS finalAmountIdr,
        shipping_idr AS shippingIdr` +
            salePeriod +
            ' ORDER BY completed_at DESC,id DESC LIMIT ? OFFSET ?',
        )
        .bind(...period, limit, (page - 1) * limit),
      page,
      limit,
    )
    return { ...data, monthWib, total: data.completedOrders }
  }

  async cashflow(monthWib: string, page: number, limit: number) {
    const period = range(monthWib)
    const data = await this.paginated<CashTotal & { total: number }, CashRow>(
      this.db.prepare(cashTotal + ',count(*) AS total' + cashPeriod).bind(...period),
      this.db
        .prepare(
          `SELECT p.id,p.order_id AS orderId,
        (SELECT reference FROM orders WHERE id=p.order_id) AS reference,
        p.type,p.amount_idr AS amountIdr,p.paid_at AS paidAt,p.merchant_reference AS merchantReference,
        p.related_payment_id AS relatedPaymentId,p.reason` +
            cashPeriod +
            ' ORDER BY p.paid_at DESC,p.id DESC LIMIT ? OFFSET ?',
        )
        .bind(...period, limit, (page - 1) * limit),
      page,
      limit,
    )
    return { ...data, monthWib }
  }

  async balances(page: number, limit: number, kind?: BalanceKind) {
    const selected = kind ?? null
    return this.paginated<BalanceTotal & { total: number }, BalanceRow>(
      this.db
        .prepare(
          reconciliation +
            `
        SELECT count(*) FILTER (WHERE kind='due') AS openOrders,
          coalesce(sum(balance_idr) FILTER (WHERE kind='due'),0) AS outstandingIdr,
          count(*) FILTER (WHERE kind='overpaid') AS overpaidOrders,
          coalesce(sum(-balance_idr) FILTER (WHERE kind='overpaid'),0) AS overpaidIdr,
          count(*) FILTER (WHERE kind='cancelled') AS cancelledOrders,
          coalesce(sum(net_paid_idr) FILTER (WHERE kind='cancelled'),0) AS cancelledIdr,
          count(*) FILTER (WHERE kind IS NOT NULL AND (? IS NULL OR kind=?)) AS total
        FROM balances`,
        )
        .bind(selected, selected),
      this.db
        .prepare(
          reconciliation +
            `
        SELECT b.order_id AS orderId,o.reference,b.kind,b.status,o.needed_on AS neededOn,
          b.final_amount_idr AS finalAmountIdr,b.net_paid_idr AS netPaidIdr,b.balance_idr AS balanceIdr
        FROM balances b JOIN orders o ON b.order_id=o.id
        WHERE b.kind IS NOT NULL AND (? IS NULL OR b.kind=?)
        ORDER BY o.needed_on,o.id LIMIT ? OFFSET ?`,
        )
        .bind(selected, selected, limit, (page - 1) * limit),
      page,
      limit,
    )
  }
}
