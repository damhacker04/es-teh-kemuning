import type { ReportOverview, ReportTotals } from '../../../contracts/report-view'

// Hanya periode tervalidasi dan angka dari ringkasan, tanpa catatan bebas,
// identitas pelanggan, referensi merchant atau data dari halaman pesanan.
export function reportCsv(data: ReportOverview) {
  const fields: [keyof ReportTotals, string][] = [
    ['completedOrders', 'Pesanan selesai'],
    ['cups', 'Cup'],
    ['salesIdr', 'Omzet'],
    ['receipts', 'Jumlah penerimaan'],
    ['receivedIdr', 'Kas masuk'],
    ['refundsIdr', 'Pengembalian QRIS (negatif)'],
    ['adjustmentsIdr', 'Koreksi QRIS'],
    ['expenseCount', 'Jumlah biaya'],
    ['expensesIdr', 'Biaya operasional'],
    ['outflowsIdr', 'Total pengeluaran'],
    ['netCashIdr', 'Kas bersih'],
    ['estimatedProfitIdr', 'Estimasi laba bersih'],
  ]
  const row = (label: string, values: ReportTotals) =>
    [label, ...fields.map(([field]) => values[field])].join(';')
  return (
    [
      ['Periode WIB (Rp)', ...fields.map(([, title]) => title)].join(';'),
      ...data.trend.map((entry) =>
        row(entry.key.length === 2 ? data.period + ' ' + entry.key + ':00' : entry.key, entry),
      ),
      row('Total ' + data.period, data.totals),
    ].join('\r\n') + '\r\n'
  )
}

export function downloadReport(data: ReportOverview) {
  const file = new Blob(['\ufeff', reportCsv(data)], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.download = 'laporan-' + data.period + '.csv'
  a.href = URL.createObjectURL(file)
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
