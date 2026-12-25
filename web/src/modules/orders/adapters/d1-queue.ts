import type { OrderFilter, OrderQueue, QueueEntry } from '../application/queue'

// Harga yang belum lengkap tidak boleh terlihat sebagai estimasi total.
const selectQueue = `SELECT id, reference, needed_on AS neededOn, needed_time AS neededTime, status, version,
  final_amount_idr AS finalAmountIdr, source, delivery, purpose, created_at AS createdAt,
  (SELECT sum(qty) FROM order_items WHERE order_id=orders.id) AS totalCups,
  (SELECT CASE WHEN count(*)=count(unit_price_idr) THEN sum(qty*unit_price_idr) END
    FROM order_items WHERE order_id=orders.id) AS estimatedIdr
  FROM orders`

export class D1Queue implements OrderQueue {
  constructor(private readonly db: D1Database) {}
  async list(filter: OrderFilter) {
    const { reference, status, date, from, to, page, limit } = filter
    const clauses: string[] = [],
      values: string[] = []
    for (const [clause, value] of [
      ['reference = ?', reference],
      ['status = ?', status],
      ['needed_on = ?', date],
      ['needed_on >= ?', from],
      ['needed_on <= ?', to],
    ] as const) {
      if (value !== undefined) {
        clauses.push(clause)
        values.push(value)
      }
    }
    const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : ''
    const count = this.db.prepare('SELECT count(*) AS total FROM orders' + where)
    const [rows, counts] = await this.db.batch([
      this.db
        .prepare(
          `${selectQueue} ${where}
        ORDER BY CASE status WHEN 'requested' THEN 0 WHEN 'confirmed' THEN 1
          WHEN 'preparing' THEN 1 WHEN 'ready' THEN 1 ELSE 2 END, needed_on, needed_time NULLS LAST, created_at DESC, id
        LIMIT ? OFFSET ?`,
        )
        .bind(...values, limit, (page - 1) * limit),
      values.length ? count.bind(...values) : count,
    ])
    if (!rows || !counts?.results[0]) throw new Error('Antrean tidak tersedia.')
    return {
      orders: rows.results as QueueEntry[],
      page,
      limit,
      total: (counts.results[0] as { total: number }).total,
    }
  }
  async recent(reference?: string) {
    return (await this.list({ reference, page: 1, limit: 20 })).orders
  }
  async dashboard(day: { date: string; start: number; end: number }) {
    type Metrics = {
      pending: number
      today: number
      completedToday: number
      cashIdr: number
      depositPending: number
      settlementDue: number
    }
    // Hitung ringkasan, jatuh tempo dan antrean dari transaksi baca yang sama.
    const [metrics, queue, schedule] = await this.db.batch([
      this.db
        .prepare(
          `
        SELECT (SELECT count(*) FROM orders WHERE status='requested') AS pending,
          (SELECT count(*) FROM orders WHERE needed_on = ?1 AND status IN ('confirmed','preparing','ready','completed')) AS today,
          (SELECT count(*) FROM orders WHERE completed_at>=?2 AND completed_at<?3) AS completedToday,
          (SELECT coalesce(sum(amount_idr),0) FROM payments WHERE paid_at>=?2 AND paid_at<?3)
            - (SELECT coalesce(sum(amount_idr),0) FROM operating_expenses
               WHERE voided_at IS NULL AND spent_at>=?2 AND spent_at<?3) AS cashIdr,
          count(*) FILTER (WHERE o.deposit_due_idr>b.net_paid_idr) AS depositPending,
          count(*) FILTER (WHERE o.purpose='acara' AND
            date(o.needed_on,printf('-%d days',coalesce(json_extract(o.policy_snapshot,'$.settlementDaysBefore'),1)))<=?1
          ) AS settlementDue
        FROM orders o JOIN order_balances b ON o.id=b.order_id WHERE b.balance_idr>0
      `,
        )
        .bind(day.date, day.start, day.end),
      this.db
        .prepare(
          `
        ${selectQueue} WHERE status IN ('requested','confirmed','preparing','ready')
        ORDER BY CASE
          WHEN status<>'requested' AND needed_on<=?1 THEN 0
          WHEN status='requested' AND needed_on>=?1 THEN 1
          WHEN status<>'requested' THEN 2
          ELSE 3 END,needed_on,created_at DESC,id LIMIT 20
      `,
        )
        .bind(day.date),
      this.db
        .prepare(
          `${selectQueue} WHERE needed_on=? AND status IN ('confirmed','preparing','ready')
        ORDER BY needed_time NULLS LAST, created_at, id LIMIT 6`,
        )
        .bind(day.date),
    ])
    const totals = metrics?.results[0] as Metrics | undefined
    if (!totals || !queue || !schedule || !Object.values(totals).every(Number.isSafeInteger))
      throw new Error('Ringkasan tidak tersedia')
    return {
      ...totals,
      date: day.date,
      schedule: schedule.results as QueueEntry[],
      orders: queue.results as QueueEntry[],
    }
  }
}
