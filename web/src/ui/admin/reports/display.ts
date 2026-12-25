import type { ReportOverview, ReportSale } from '../../../contracts/report-view'
import { expenseCategories } from '../../../modules/expenses/domain/expense'
import { element, money, textNode } from '../../shared/display'
import { detailHash, link, node, timestamp, dateLabel } from '../orders/presentation'
import { ledgerUrl } from '../payments/actions'
import { amountLine, names, pager, signed } from '../payments/display'
import { wibInput } from '../wib-time'

function paymentDetails(row: ReportSale) {
  const values = node('dl', 'money-values')
  amountLine(values, 'Total pesanan', money(row.finalAmountIdr))
  if (row.shippingIdr) amountLine(values, 'Termasuk ongkir', money(row.shippingIdr))
  for (const item of row.payments) {
    const label = item.type === 'deposit' ? 'DP' : names[item.type]
    const when = dateLabel(wibInput(item.paidAt).slice(0, 10))
    amountLine(values, label + ' · ' + when, signed(item.amountIdr))
  }
  if (row.paymentCount > row.payments.length)
    amountLine(values, 'Mutasi terbaru', row.payments.length + ' dari ' + row.paymentCount)
  amountLine(values, 'Pembayaran bersih', signed(row.netPaidIdr))
  amountLine(
    values,
    row.balanceIdr < 0 ? 'Kelebihan bayar' : 'Sisa tagihan',
    money(Math.abs(row.balanceIdr)),
    true,
  )
  return values
}

export function renderSales(data: ReportOverview, onPage: (page: number) => void, reset: boolean) {
  const panel = element('report-orders')
  const opened = reset
    ? []
    : Array.from(
        panel.querySelectorAll<HTMLDetailsElement>('details[open]'),
        (item) => item.dataset.order,
      )
  const firstVisit = reset || !panel.querySelector('details')
  panel.replaceChildren()
  element('sales-count').textContent = data.total + ' pesanan'
  for (const [index, row] of data.rows.entries()) {
    const details = document.createElement('details')
    details.dataset.order = row.orderId
    details.open = firstVisit ? index === 0 : opened.includes(row.orderId)
    const summary = textNode('summary', '')
    const label = node('span', 'sale-heading')
    label.append(
      textNode('strong', row.reference),
      textNode('small', timestamp(row.completedAt) + ' · ' + row.cups + ' cup'),
    )
    summary.append(label, textNode('strong', money(row.finalAmountIdr)))
    const content = node('div', 'stack sale-body')
    content.append(
      paymentDetails(row),
      link('Riwayat pembayaran', ledgerUrl(row.orderId), 'button outline'),
      link('Rincian pesanan →', '/pesanan' + detailHash(row.orderId)),
    )
    details.append(summary, content)
    panel.append(details)
  }
  if (!data.total) panel.append(textNode('p', 'Belum ada pesanan yang selesai pada periode ini.'))
  pager(panel, 'sales', data, onPage)
}

export function renderSummary(data: ReportOverview) {
  const { totals: t, balances: b } = data
  element('report-sales').textContent = money(t.salesIdr)
  element('report-cups').textContent = t.completedOrders + ' pesanan · ' + t.cups + ' cup'
  element('report-received').textContent = money(t.receivedIdr)
  element('report-count').textContent = t.receipts + ' penerimaan QRIS'
  element('report-outstanding').textContent = money(b.outstandingIdr)
  const review = b.overpaidOrders + b.cancelledOrders
  const caption = b.openOrders
    ? b.openOrders + ' belum lunas'
    : review
      ? review + ' perlu diperiksa'
      : 'Semua lunas'
  element('report-open').textContent = caption + ' · Semua periode'
  element<HTMLAnchorElement>('report-balances').href = b.openOrders
    ? '/pembayaran#tagihan'
    : '/pembayaran'
  element('report-review').hidden = !review
  const exceptions = element('report-exceptions')
  exceptions.replaceChildren()
  if (b.overpaidOrders)
    amountLine(exceptions, 'Kelebihan bayar (' + b.overpaidOrders + ')', money(b.overpaidIdr))
  if (b.cancelledOrders)
    amountLine(exceptions, 'Dana pesanan batal (' + b.cancelledOrders + ')', money(b.cancelledIdr))
  element('report-spent').textContent = money(t.outflowsIdr)
  element('report-net').textContent = signed(t.netCashIdr)
  element('report-profit').textContent = signed(t.estimatedProfitIdr)
  const cash = element('report-cash')
  cash.replaceChildren()
  amountLine(cash, 'Kas masuk QRIS', money(t.receivedIdr))
  amountLine(cash, 'Pengembalian QRIS', signed(t.refundsIdr))
  amountLine(cash, 'Koreksi pembayaran', signed(t.adjustmentsIdr))
  amountLine(cash, 'Biaya operasional', signed(-t.expensesIdr))
  amountLine(cash, 'Kas bersih', signed(t.netCashIdr), true)
  const estimate = element('report-estimate')
  estimate.replaceChildren()
  amountLine(estimate, 'Nilai pesanan selesai', money(t.salesIdr))
  amountLine(estimate, 'Biaya operasional', signed(-t.expensesIdr))
  amountLine(estimate, 'Estimasi laba bersih', signed(t.estimatedProfitIdr), true)
  const categories = element('report-categories')
  const amounts = node('dl', 'money-values')
  for (const item of data.categories)
    amountLine(
      amounts,
      expenseCategories[item.category] + ' (' + item.count + ')',
      money(item.amountIdr),
    )
  categories.replaceChildren(
    data.categories.length ? amounts : textNode('p', 'Belum ada biaya operasional.'),
  )
  const payments = element<HTMLAnchorElement>('report-payments')
  payments.href =
    data.period.length === 4 ? '/pembayaran' : '/pembayaran?month=' + data.period.slice(0, 7)
  payments.textContent =
    data.period.length === 4 ? 'Buka menu pembayaran' : 'Periksa QRIS bulan tersebut'
}
