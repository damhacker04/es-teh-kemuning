import type { ReportBucket, ReportOverview } from '../../../contracts/report-view'
import { element, textNode } from '../../shared/display'
import { node, button } from '../orders/presentation'
import { signed } from '../payments/display'
import { bucketLabel } from './period'

type Metric = [
  'salesIdr' | 'receivedIdr' | 'outflowsIdr' | 'netCashIdr' | 'estimatedProfitIdr',
  string,
  string,
]
const flow: Metric[] = [
  ['salesIdr', 'Omzet', 'wine'],
  ['receivedIdr', 'Masuk', 'mint'],
  ['outflowsIdr', 'Keluar', 'gold'],
]
const result: Metric[] = [
  ['netCashIdr', 'Kas', 'mint'],
  ['estimatedProfitIdr', 'Laba', 'wine'],
]
const pageSize = 4
const hasActivity = (b: ReportBucket) =>
  Boolean(b.receipts || b.completedOrders || b.expenseCount || b.refundsIdr || b.adjustmentsIdr)

function point(entry: ReportBucket, metrics: Metric[], ceiling: number) {
  const row = node('li', 'trend-point')
  row.append(textNode('strong', bucketLabel(entry.key)))
  const bars = node('div', 'trend-series')
  for (const [field, title, shade] of metrics) {
    const value = entry[field]
    const line = node('div', 'trend-line ' + (value < 0 ? 'negative' : shade))
    const bar = document.createElement('meter')
    bar.setAttribute('aria-hidden', 'true')
    bar.min = 0
    bar.max = ceiling
    bar.value = Math.abs(value)
    line.append(textNode('span', title), bar, textNode('strong', signed(value)))
    bars.append(line)
  }
  row.append(bars)
  return row
}

export function trendView() {
  const selector = element<HTMLSelectElement>('trend-metric')
  const title = element('trend-title')
  const panel = element('report-trend')
  let rows: ReportBucket[] = []
  let end = 0
  let period = ''
  function draw() {
    const profit = selector.value === 'profit'
    const metrics = profit ? result : flow
    element('trend-intro').textContent = profit
      ? 'Kas bersih dan estimasi laba setelah biaya usaha. Nilai negatif ditandai minus.'
      : 'Omzet saat pesanan selesai. Kas masuk dan keluar mengikuti waktu transaksi.'
    if (!rows.some(hasActivity)) {
      panel.replaceChildren(
        node('p', 'notice', 'Belum ada penjualan atau transaksi pada periode ini.'),
      )
      return
    }
    // Skala selalu mengikuti seluruh periode agar antarhalaman bisa dibandingkan.
    const max = Math.max(1, ...rows.flatMap((b) => metrics.map(([key]) => Math.abs(b[key]))))
    const list = node('ol', 'trend-list')
    list.setAttribute('aria-label', title.textContent ?? 'Grafik')
    const start = Math.max(0, end - pageSize)
    for (const item of rows.slice(start, end)) list.append(point(item, metrics, max))
    panel.replaceChildren(list)
    if (rows.length <= pageSize) return
    function move(to: number) {
      end = to
      draw()
      title.focus()
    }
    const navigation = node('div', 'cash-pager')
    const prev = button('Lebih awal', 'trend-prev', () => move(start), true)
    const next = button(
      'Lebih baru',
      'trend-next',
      () => move(Math.min(rows.length, end + pageSize)),
      true,
    )
    prev.disabled = !start
    next.disabled = end === rows.length
    navigation.append(prev, textNode('span', start + 1 + '–' + end + ' / ' + rows.length), next)
    panel.append(navigation)
  }
  selector.onchange = draw
  return (data: ReportOverview) => {
    const hourly = data.period.length === 10
    const label = hourly ? 'per jam' : data.period.length === 7 ? 'harian' : 'bulanan'
    title.textContent = 'Rincian ' + label
    const latest = rows.findLastIndex(hasActivity)
    const previousLength = rows.length
    rows = data.trend
    const last = rows.findLastIndex(hasActivity)
    if (period !== data.period || previousLength !== rows.length || latest !== last) {
      // Buka halaman dengan kegiatan terakhir, meski hari ini belum ada transaksi.
      end =
        last < 0
          ? rows.length
          : rows.length - Math.floor((rows.length - 1 - last) / pageSize) * pageSize
    }
    period = data.period
    draw()
  }
}
