import type { ReportInterval, ReportSale, ReportSnapshot } from '../application/overview'
import { balanceTotals, checked } from './queries'

const dateFormats = { hour: '%H', day: '%Y-%m-%d', month: '%Y-%m' }
const completed = "FROM orders WHERE status='completed' AND completed_at>=?1 AND completed_at<?2"
const activeExpenses =
  'FROM operating_expenses WHERE spent_at>=?1 AND spent_at<?2 AND voided_at IS NULL'
const cups = '(SELECT coalesce(sum(qty),0) FROM order_items WHERE order_id=orders.id)'
const latest = completed + ' ORDER BY completed_at DESC,id DESC LIMIT ?3 OFFSET ?4'

// Jumlahkan cup per pesanan. Menggabungkan item dan pembayaran di baris yang sama
// akan menggandakan omzet, terutama saat ada beberapa rasa, DP dan pelunasan.
const sales = `SELECT strftime(?3,completed_at,'unixepoch','+7 hours') AS key,
  count(*) AS completedOrders, sum(final_amount_idr) AS salesIdr, sum(${cups}) AS cups
  ${completed} GROUP BY key`
const payments = `SELECT strftime(?3,paid_at,'unixepoch','+7 hours') AS key,
  count(*) FILTER (WHERE type IN ('deposit','settlement')) AS receipts,
  coalesce(sum(amount_idr) FILTER (WHERE type IN ('deposit','settlement')),0) AS receivedIdr,
  coalesce(sum(amount_idr) FILTER (WHERE type='refund'),0) AS refundsIdr,
  coalesce(sum(amount_idr) FILTER (WHERE type='adjustment'),0) AS adjustmentsIdr
  FROM payments WHERE paid_at>=?1 AND paid_at<?2 GROUP BY key`
const expenses = `SELECT strftime(?3,spent_at,'unixepoch','+7 hours') AS key,
  count(*) AS expenseCount, sum(amount_idr) AS expensesIdr ${activeExpenses} GROUP BY key`
const categories = `SELECT category, count(*) AS count, sum(amount_idr) AS amountIdr
  ${activeExpenses} GROUP BY category ORDER BY amountIdr DESC, category`

// Rincian mengikuti waktu selesai, tetapi saldonya memakai seluruh riwayat pesanan.
const orders = `SELECT id AS orderId,reference,completed_at AS completedAt,
  final_amount_idr AS finalAmountIdr,shipping_idr AS shippingIdr,${cups} AS cups,
  (SELECT count(*) FROM payments WHERE order_id=orders.id) AS paymentCount,
  (SELECT coalesce(sum(amount_idr),0) FROM payments WHERE order_id=orders.id) AS netPaidIdr
  ${latest}`
const details = `WITH selected AS (SELECT id ${latest}), ranked AS (
  SELECT p.order_id AS orderId,p.id,p.type,p.paid_at AS paidAt,p.amount_idr AS amountIdr,
    row_number() OVER (PARTITION BY p.order_id ORDER BY p.paid_at DESC,p.id DESC) AS position
  FROM selected s JOIN payments p ON p.order_id=s.id
)
SELECT orderId,id,type,paidAt,amountIdr FROM ranked
WHERE position<=10 ORDER BY orderId,position`

type OrderSummary = Omit<ReportSale, 'balanceIdr' | 'payments'>
type Entry = ReportSale['payments'][number]
function saleRows(summaries: OrderSummary[], transactions: (Entry & { orderId: string })[]) {
  const byOrder = new Map<string, Entry[]>()
  for (const { orderId, ...payment } of transactions) {
    const list = byOrder.get(orderId) ?? []
    list.push(checked(payment))
    byOrder.set(orderId, list)
  }
  return summaries.map((row) =>
    checked({
      ...row,
      balanceIdr: row.finalAmountIdr - row.netPaidIdr,
      payments: byOrder.get(row.orderId) ?? [],
    }),
  )
}

export async function readSnapshot(
  db: D1Database,
  { start, end }: { start: number; end: number },
  interval: ReportInterval,
  page: number,
  limit: number,
): Promise<ReportSnapshot> {
  const group = (sql: string) => db.prepare(sql).bind(start, end, dateFormats[interval])
  const paged = (sql: string) => db.prepare(sql).bind(start, end, limit, (page - 1) * limit)
  // Satu transaksi baca untuk grafik, kategori, saldo dan dua kueri per halaman,
  // tanpa permintaan tambahan untuk setiap pesanan.
  const [sale, cash, expense, category, balance, order, detail] = await db.batch([
    group(sales),
    group(payments),
    group(expenses),
    db.prepare(categories).bind(start, end),
    db.prepare(balanceTotals + ' FROM balances'),
    paged(orders),
    paged(details),
  ])
  if (!sale || !cash || !expense || !category || !balance || !order || !detail)
    throw new Error('Rincian laporan tidak tersedia.')
  return {
    sales: sale.results as ReportSnapshot['sales'],
    payments: cash.results as ReportSnapshot['payments'],
    expenses: expense.results as ReportSnapshot['expenses'],
    categories: (category.results as ReportSnapshot['categories']).map((row) => checked(row)),
    balances: checked(balance.results[0] as ReportSnapshot['balances']),
    rows: saleRows(
      order.results as OrderSummary[],
      detail.results as (Entry & { orderId: string })[],
    ),
  }
}
