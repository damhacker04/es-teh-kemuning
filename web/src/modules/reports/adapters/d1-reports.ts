import type { MonthlyReport, ReportReader } from '../application/ports'

export class D1Reports implements ReportReader {
  private readonly db: D1Database

  constructor(db: D1Database) {
    this.db = db
  }

  async monthly(monthWib: string): Promise<MonthlyReport> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthWib)) throw new RangeError('Bulan WIB tidak valid')
    // Nilai selesai dan penerimaan mengikuti tanggal berbeda. Gabung setelah agregasi.
    const report = await this.db
      .prepare(
        `
      SELECT m.month_wib AS monthWib, coalesce(s.completed_orders, 0) AS completedOrders,
             coalesce(s.sales_idr, 0) AS salesIdr, coalesce(c.received_idr, 0) AS receivedIdr,
             coalesce(c.refunds_idr, 0) AS refundsIdr, coalesce(c.adjustments_idr, 0) AS adjustmentsIdr,
             coalesce(c.net_cash_idr, 0) AS netCashIdr
      FROM (SELECT ? AS month_wib) m
      LEFT JOIN monthly_sales s ON s.month_wib = m.month_wib
      LEFT JOIN monthly_cashflow c ON c.month_wib = m.month_wib
    `,
      )
      .bind(monthWib)
      .first<MonthlyReport>()
    if (!report) throw new Error('Laporan tidak tersedia')
    return report
  }
}
