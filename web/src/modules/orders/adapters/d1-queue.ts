import type { OrderQueue, QueueEntry } from '../application/queue'

export class D1Queue implements OrderQueue {
  constructor(private readonly db: D1Database) {}
  async recent(reference?: string) {
    const select = 'SELECT reference, needed_on AS neededOn, status FROM orders'
    const query = reference
      ? this.db.prepare(select + ' WHERE reference = ?').bind(reference)
      : this.db.prepare(
          select +
            ` ORDER BY CASE status WHEN 'requested' THEN 0 WHEN 'confirmed' THEN 1
          WHEN 'preparing' THEN 1 WHEN 'ready' THEN 1 ELSE 2 END, needed_on,created_at DESC LIMIT 20`,
        )
    return (await query.all<QueueEntry>()).results
  }
  async dashboard(day: { date: string; start: number; end: number }) {
    const totals = await this.db
      .prepare(
        `
      SELECT (SELECT count(*) FROM orders WHERE status='requested') AS pending,
        (SELECT count(*) FROM orders WHERE needed_on = ? AND status IN ('confirmed','preparing','ready','completed')) AS today,
        (SELECT coalesce(sum(amount_idr),0) FROM payments WHERE paid_at >= ? AND paid_at < ?) AS cashIdr`,
      )
      .bind(day.date, day.start, day.end)
      .first<{ pending: number; today: number; cashIdr: number }>()
    if (!totals) throw new Error('Ringkasan tidak tersedia')
    return { ...totals, orders: await this.recent() }
  }
}
