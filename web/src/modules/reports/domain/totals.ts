import { reportKeys } from './period'

export interface SalesActivity {
  completedOrders: number
  cups: number
  salesIdr: number
}

export interface PaymentActivity {
  receipts: number
  receivedIdr: number
  refundsIdr: number
  adjustmentsIdr: number
}

export interface ExpenseActivity {
  expenseCount: number
  expensesIdr: number
}

interface Activity extends SalesActivity, PaymentActivity, ExpenseActivity {}

export interface ReportTotals extends Activity {
  outflowsIdr: number
  netCashIdr: number
  estimatedProfitIdr: number
}

export interface ReportBucket extends ReportTotals {
  key: string
}

// Periode tahunan dapat melampaui batas rupiah aman walaupun semua bulan valid.
// Jumlahkan sebagai integer eksak, termasuk saat ada koreksi dengan tanda berbeda.
function sum(values: number[]) {
  if (!values.every(Number.isSafeInteger)) throw new Error('Nilai laporan tidak valid.')
  const total = Number(values.reduce((value, n) => value + BigInt(n), 0n))
  if (!Number.isSafeInteger(total)) throw new Error('Nilai laporan melampaui ketelitian rupiah.')
  return total
}

function totals(rows: Partial<Activity>[]): ReportTotals {
  const field = (name: keyof Activity) => sum(rows.map((row) => row[name] ?? 0))
  const salesIdr = field('salesIdr')
  const receivedIdr = field('receivedIdr')
  const refundsIdr = field('refundsIdr')
  const adjustmentsIdr = field('adjustmentsIdr')
  const expensesIdr = field('expensesIdr')
  return {
    completedOrders: field('completedOrders'),
    cups: field('cups'),
    salesIdr,
    receipts: field('receipts'),
    receivedIdr,
    refundsIdr,
    adjustmentsIdr,
    expensesIdr,
    expenseCount: field('expenseCount'),
    // Refund bernilai negatif. Koreksi mengubah catatan, bukan pengeluaran baru.
    outflowsIdr: sum([expensesIdr, -refundsIdr]),
    netCashIdr: sum([receivedIdr, refundsIdr, adjustmentsIdr, -expensesIdr]),
    // Omzet termasuk ongkir saat pesanan selesai. DP dan pelunasan hanya masuk kas.
    estimatedProfitIdr: sum([salesIdr, -expensesIdr]),
  }
}

export function summarize(
  period: string,
  activities: ((SalesActivity | PaymentActivity | ExpenseActivity) & { key: string })[],
) {
  const slots = new Map(reportKeys(period).map((key) => [key, [] as Partial<Activity>[]]))
  for (const activity of activities) {
    const slot = slots.get(activity.key)
    if (!slot) throw new Error('Transaksi di luar periode laporan.')
    slot.push(activity)
  }
  const trend = Array.from(slots, ([key, rows]) => ({ key, ...totals(rows) }))
  return { totals: totals(trend), trend }
}
