import type { OrderQueue } from '../../../contracts/order-view'
import { element, textNode } from '../../shared/display'
import { signed } from '../payments/display'
import { adminRequest } from '../api'
import { serverNow } from '../session'
import { detailHash, link, method, node, renderRows } from './presentation'

export async function home(signal: AbortSignal) {
  const data = await adminRequest<Awaited<ReturnType<OrderQueue['dashboard']>>>('/api/dashboard', {
    signal,
  })
  const hour = (Math.floor(serverNow() / 3600) + 7) % 24
  const greeting =
    hour < 4 ? 'malam' : hour < 11 ? 'pagi' : hour < 15 ? 'siang' : hour < 18 ? 'sore' : 'malam'
  element('home-title').textContent =
    'Selamat ' + greeting + ', ' + element('owner-name').textContent + '!'
  element('home-date').textContent =
    new Date(data.date + 'T00:00:00Z').toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }) + ' · WIB'
  element('today').textContent = String(data.today)
  element('completedToday').textContent = String(data.completedToday)
  element('cashIdr').textContent = signed(data.cashIdr)
  element<HTMLAnchorElement>('cash-report').href = '/laporan?period=' + data.date
  const pending = element('pending')
  pending.hidden = !data.pending
  const count = pending.querySelector('span')
  if (count) count.textContent = data.pending + ' permintaan perlu dikonfirmasi'
  const notices = []
  if (data.depositPending) notices.push(data.depositPending + ' pesanan menunggu DP')
  if (data.settlementDue)
    notices.push(data.settlementDue + ' pelunasan jatuh tempo atau lewat waktu')
  element('due').hidden = !notices.length
  element('due').textContent = notices.join(' · ')
  const schedule = element('schedule')
  schedule.replaceChildren()
  if (!data.schedule.length)
    schedule.append(
      textNode('p', 'Tidak ada pesanan yang perlu disiapkan atau diserahkan hari ini.'),
    )
  for (const order of data.schedule) {
    const row = link('', '/pesanan' + detailHash(order.id), 'schedule-row')
    const info = node('span', 'row-ref')
    info.append(
      textNode('strong', order.reference),
      textNode('small', order.totalCups + ' cup · ' + method(order.delivery)),
    )
    row.append(
      node(
        'span',
        'order-badge ' + order.status,
        order.neededTime?.replace(':', '.') ?? 'Tanpa jam',
      ),
      info,
    )
    schedule.append(row)
  }
  renderRows(data.orders)
  return data.orders.length ? '' : 'Belum ada pesanan dalam antrean.'
}
