import type { OrderDetail, Transition } from '../../../contracts/order-view'
import { canTransition, closesWithoutDelivery } from '../../../modules/orders/domain/status'
import { money, textNode } from '../../shared/display'
import { cupArt, sizeLabels } from '../product-form'
import { orderHistory } from './history'
import { badge, button, clock, dateLabel, link, method, node, timestamp } from './presentation'
import { actions, paymentNotice } from './workflow'
import { paymentActions } from '../payments/actions'
import { wibInput } from '../wib-time'

function value(box: HTMLElement, label: string, text: string, emphasize = false) {
  const row = node('div', emphasize ? 'order-total' : '')
  row.append(textNode('dt', label), textNode('dd', text))
  box.append(row)
}

function items(order: OrderDetail) {
  const panel = node('section', 'panel stack item-panel')
  const title = node('div', 'order-heading')
  title.append(textNode('h2', 'Rincian pesanan'), badge(order.status, order.delivery))
  panel.append(title)
  let subtotal = 0,
    pending = 0
  for (const item of order.items) {
    const row = node('div', 'order-item')
    const image = new Image(52, 64)
    image.alt = ''
    image.src = cupArt(item.variantId)
    const size = item.resolvedSize ?? item.size
    const price = item.resolvedUnitPriceIdr ?? item.unitPriceIdr
    const volume = item.volumeMl ? ' ' + item.volumeMl + ' ml' : ''
    const info = document.createElement('div')
    info.append(textNode('strong', item.productName))
    if (size === 'pending' || price === null) {
      pending += item.qty
      info.append(textNode('p', item.qty + ' cup · Ukuran dan harga belum ditentukan'))
    } else {
      subtotal += item.qty * price
      info.append(
        textNode('p', item.qty + ' × ' + money(price) + ' · ' + sizeLabels[size] + volume),
      )
      if (item.resolvedSize)
        info.append(textNode('small', 'Ukuran dan harga disepakati saat konfirmasi'))
    }
    row.append(image, info)
    panel.append(row)
  }
  const meta = node('dl', 'order-values')
  value(meta, 'Keperluan', order.purpose === 'acara' ? 'Acara' : 'Pesanan biasa')
  value(meta, 'Penerimaan', method(order.delivery))
  value(meta, 'Tanggal', dateLabel(order.neededOn))
  value(
    meta,
    order.delivery === 'ambil' ? 'Jam pengambilan' : 'Jam pengantaran',
    order.neededTime ? clock(order.neededTime) : 'Belum ditentukan',
  )
  if (
    order.neededOn !== order.requestedNeededOn ||
    order.neededTime !== order.requestedNeededTime
  ) {
    const time = order.requestedNeededTime ? ' · ' + clock(order.requestedNeededTime) : ''
    value(meta, 'Jadwal awal', dateLabel(order.requestedNeededOn) + time)
  }
  const channel =
    order.manualChannel === 'whatsapp'
      ? 'WhatsApp'
      : order.manualChannel === 'stand'
        ? 'Stan'
        : 'Manual'
  value(meta, 'Asal pesanan', order.source === 'web' ? 'Situs pelanggan' : channel)
  panel.append(meta)
  if (order.notes) {
    const notes = node('div', 'order-notes')
    notes.append(textNode('strong', 'Catatan'), textNode('p', order.notes))
    panel.append(notes)
  }
  const amounts = node('dl', 'order-values')
  value(amounts, pending ? 'Subtotal sementara' : 'Subtotal', subtotal ? money(subtotal) : '—')
  if (pending) value(amounts, 'Menunggu harga', pending + ' cup')
  value(
    amounts,
    'Ongkir',
    order.delivery === 'ambil'
      ? money(0)
      : order.shippingIdr === null
        ? 'Belum ditentukan'
        : money(order.shippingIdr),
  )
  if (order.adjustmentIdr !== 0)
    value(
      amounts,
      'Penyesuaian',
      (order.adjustmentIdr < 0 ? '−' : '+') + money(Math.abs(order.adjustmentIdr)),
    )
  if (order.adjustmentReason) value(amounts, 'Alasan', order.adjustmentReason)
  if (order.finalAmountIdr !== null)
    value(amounts, 'Nilai pesanan', money(order.finalAmountIdr), true)
  else
    value(
      amounts,
      'Total usulan',
      pending
        ? 'Belum lengkap'
        : money(subtotal) + (order.delivery === 'antar' ? ' sebelum ongkir' : ''),
      true,
    )
  panel.append(amounts)
  return panel
}
export function paymentValues(order: OrderDetail) {
  const values = node('dl', 'order-values')
  value(
    values,
    closesWithoutDelivery(order.status) ? 'Dana bersih' : 'Sudah dibayar',
    money(order.netPaidIdr),
  )
  if (order.depositDueIdr) {
    const label =
      order.purpose === 'acara'
        ? 'DP acara · ' + order.policies.depositPercent + '%'
        : 'DP disepakati'
    value(values, label, money(order.depositDueIdr))
    if (order.depositBasis && order.shippingIdr)
      value(
        values,
        'Dasar DP',
        order.depositBasis === 'withShipping' ? 'Termasuk ongkir' : 'Tanpa ongkir',
      )
  }
  if (order.balanceIdr !== null) {
    value(
      values,
      order.balanceIdr < 0 ? 'Kelebihan dana' : 'Sisa tagihan',
      money(Math.abs(order.balanceIdr)),
      true,
    )
  }
  return values
}

export function showDetail(
  target: HTMLElement,
  order: OrderDetail,
  signal: AbortSignal,
  reload: () => void,
  review: (status: Transition['status']) => void,
  notice?: string,
) {
  const header = node('header', 'stack')
  const top = node('div', 'order-heading')
  top.append(
    link('← Semua pesanan', '#', 'order-back'),
    button('Muat ulang', 'order-reload', reload, true),
  )
  const heading = textNode('h1', order.reference)
  heading.tabIndex = -1
  header.append(top, heading, textNode('p', 'Masuk ' + timestamp(order.createdAt)))
  const columns = node('div', 'order-columns')
  const panel = node('section', 'panel stack order-actions')
  panel.append(
    textNode('h2', order.status === 'requested' ? 'Konfirmasi' : 'Pembayaran'),
    paymentValues(order),
  )
  const [title, description] = paymentNotice(order)
  const note = node('div', 'order-note' + (order.balanceIdr === 0 ? ' paid' : ''))
  note.append(textNode('strong', title), textNode('p', description))
  panel.append(note)
  if (canTransition(order.status, 'confirmed')) {
    const confirm = link('Konfirmasi pesanan', '#konfirmasi/' + order.id, 'button')
    confirm.id = 'open-confirm'
    panel.append(confirm)
  }
  const options = actions(order)
  panel.append(...paymentActions(order, true))
  for (const key of Object.keys(options) as Transition['status'][]) {
    if (canTransition(order.status, key))
      panel.append(
        button(
          options[key],
          'action-' + key,
          () => review(key),
          closesWithoutDelivery(key) ||
            (order.status === 'confirmed' && (order.balanceIdr ?? 0) > 0),
        ),
      )
  }
  if (order.status === 'completed' && order.completedAt)
    panel.append(
      link('Lihat laporan', '/laporan?period=' + wibInput(order.completedAt).slice(0, 7), 'button'),
    )
  if (closesWithoutDelivery(order.status)) panel.append(link('Kembali ke pesanan', '#', 'button'))
  columns.append(items(order), panel, orderHistory(order, signal))
  target.replaceChildren(header)
  if (notice) {
    const feedback = node('p', 'notice', notice)
    feedback.setAttribute('role', 'status')
    target.append(feedback)
  }
  target.append(columns)
}
