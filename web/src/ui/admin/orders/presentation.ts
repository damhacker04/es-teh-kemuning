import type { QueueEntry } from '../../../contracts/order-view'
import type { OrderStatus } from '../../../modules/orders/domain/status'
import { element, money, textNode } from '../../shared/display'
import { AdminError } from '../api'

import { labels } from './labels'
export { labels }
type Method = QueueEntry['delivery']
export const method = (delivery: Method) => (delivery === 'ambil' ? 'Ambil sendiri' : 'Diantar')
export const ready = (delivery: Method) => (delivery === 'ambil' ? 'Siap diambil' : 'Siap diantar')
export const clock = (time: string) => time.replace(':', '.') + ' WIB'
const dateOptions: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
}
const day = new Intl.DateTimeFormat('id-ID', dateOptions)
const instant = new Intl.DateTimeFormat('id-ID', {
  ...dateOptions,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const dateLabel = (iso: string) => day.format(new Date(iso + 'T00:00:00Z'))
export const timestamp = (seconds: number) => instant.format(seconds * 1000) + ' WIB'
export const detailHash = (id: string) => '#detail/' + encodeURIComponent(id)
export const problem = (error: unknown) =>
  error instanceof AdminError ? error.message : 'Data belum bisa dimuat. Coba lagi nanti.'

export function node(tag: string, className: string, text = '') {
  const item = textNode(tag, text)
  item.className = className
  return item
}
export function link(text: string, url: string, className = '') {
  const a = document.createElement('a')
  a.href = url
  a.className = className
  a.textContent = text
  return a
}
export function button(label: string, id: string, click: () => void, outline = false) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = label
  b.id = id
  if (outline) b.className = 'outline'
  b.onclick = click
  return b
}
export function badge(status: OrderStatus, delivery: Method) {
  return node(
    'span',
    'order-badge ' + status,
    status === 'ready' ? ready(delivery) : labels[status],
  )
}
export function renderRows(orders: QueueEntry[]) {
  element('order-columns').hidden = !orders.length
  const rows = orders.map((order) => {
    const wrapper = document.createElement('div')
    const a = link('', '/pesanan' + detailHash(order.id), 'order-row')
    const info = node('span', 'row-ref')
    const date = node('span', 'row-date', dateLabel(order.neededOn))
    info.append(
      textNode('strong', order.reference),
      textNode('small', order.totalCups + ' cup · ' + method(order.delivery)),
    )
    if (order.neededTime) date.append(textNode('small', clock(order.neededTime)))
    const value = node(
      'span',
      'row-value',
      order.finalAmountIdr === null && order.estimatedIdr === null
        ? 'Perlu harga'
        : money(order.finalAmountIdr ?? order.estimatedIdr),
    )
    if (order.finalAmountIdr === null && order.estimatedIdr !== null)
      value.append(textNode('small', 'Estimasi'))
    a.append(info, date, value, badge(order.status, order.delivery))
    wrapper.append(a)
    return wrapper
  })
  element('orders').replaceChildren(...rows)
}
