import type { OrderDetail, PaymentEntry } from '../../../contracts/order-view'
import type { PaymentHistory } from '../../../contracts/payment-view'
import { money, textNode } from '../../shared/display'
import { sizeLabels } from '../product-form'
import {
  button,
  dateLabel,
  detailHash,
  labels,
  link,
  node,
  timestamp,
} from '../orders/presentation'
import { ledgerUrl, paymentActions } from './actions'
import { amountLine, entryContent, icon, monthLabel, names, pager, signed } from './display'

export function itemSummary(order: OrderDetail) {
  const count = order.items.reduce((sum, item) => sum + item.qty, 0)
  const sizes = new Set(order.items.map((item) => item.resolvedSize ?? item.size))
  const [size] = sizes
  return (
    count + ' cup' + (sizes.size === 1 && size && size !== 'pending' ? ' ' + sizeLabels[size] : '')
  )
}

function badge(history: PaymentHistory) {
  if (history.status === 'cancelled') return node('span', 'order-badge', 'Dibatalkan')
  if (history.paymentStatus === 'review')
    return node('span', 'order-badge requested', 'Periksa saldo')
  if (history.paymentStatus === 'paid') return node('span', 'order-badge completed', 'Lunas')
  if (history.paymentStatus === 'partial') {
    const dp = history.depositDueIdr
    return node(
      'span',
      'order-badge confirmed',
      dp && history.netPaidIdr >= dp ? 'DP diterima' : 'Sebagian',
    )
  }
  return node(
    'span',
    'order-badge requested',
    history.finalAmountIdr === null ? 'Belum ada tagihan' : 'Belum dibayar',
  )
}

function banner(order: OrderDetail, data: PaymentHistory) {
  const hero = link('', '/pesanan' + detailHash(order.id), 'money-banner payment-hero stack')
  const head = node('div', 'order-heading')
  const title = node('span', 'money-order')
  title.append(icon('shopping-bag'), textNode('strong', order.reference))
  head.append(title, badge(data))
  const total = node('div', 'cash-net')
  total.append(
    textNode('strong', signed(data.netPaidIdr)),
    textNode(
      'small',
      itemSummary(order) + ' · ' + data.receivedCount + ' pembayaran · Dana bersih',
    ),
  )
  hero.append(head, total)
  return hero
}

function transaction(entry: PaymentEntry, page: number) {
  const row = node('li', 'payment-entry')
  row.dataset.paymentId = entry.id
  const glyph = node('span', 'payment-icon' + (entry.amountIdr < 0 ? ' reversed' : ''))
  glyph.append(icon())
  const details = entryContent(
    names[entry.type],
    entry.amountIdr,
    timestamp(entry.paidAt),
    entry.merchantReference ? 'QRIS · ' + entry.merchantReference : null,
  )
  if (entry.relatedPaymentId)
    details.append(
      textNode('small', 'Asal · ' + (entry.relatedReference ?? entry.relatedPaymentId)),
    )
  if (!entry.merchantReference && entry.type === 'refund')
    details.append(textNode('small', 'ID · ' + entry.id))
  if (entry.reason) details.append(node('p', 'payment-reason', entry.reason))
  if (entry.type !== 'adjustment') {
    if (entry.correctedIdr !== entry.amountIdr)
      details.append(textNode('small', 'Setelah koreksi · ' + signed(entry.correctedIdr)))
    if (entry.refundableIdr !== null && entry.refundableIdr !== entry.correctedIdr)
      details.append(textNode('small', 'Sisa dana penerimaan · ' + signed(entry.refundableIdr)))
    const actions = node('div', 'payment-links')
    for (const type of ['adjustment', 'refund'] as const) {
      if (type === 'refund' && !(Number(entry.refundableIdr) > 0)) continue
      const a = link(
        type === 'refund' ? 'Catat pengembalian' : 'Koreksi',
        '#' +
          type +
          '/' +
          encodeURIComponent(entry.orderId) +
          '/' +
          encodeURIComponent(entry.id) +
          '/' +
          page,
        'button outline',
      )
      a.dataset.action = type
      actions.append(a)
    }
    details.append(actions)
  }
  row.append(glyph, details)
  return row
}

function historyPanel(order: OrderDetail, data: PaymentHistory) {
  const panel = node('section', 'panel stack payment-log')
  panel.id = 'payment-history'
  panel.append(textNode('h2', 'Riwayat pembayaran'))
  const confirmation = order.history.find(
    (entry, index) =>
      entry.status === 'confirmed' && order.history[index + 1]?.status === 'requested',
  )
  if (confirmation)
    panel.append(textNode('p', 'Dikonfirmasi pada ' + timestamp(confirmation.createdAt)))
  const list = document.createElement('ol')
  for (const entry of data.payments) list.append(transaction(entry, data.page))
  if (data.total) panel.append(list)
  else panel.append(node('p', 'notice', 'Belum ada transaksi QRIS untuk pesanan ini.'))
  pager(panel, 'history', data, (n) => location.assign(ledgerUrl(order.id, n)))
  const details = link('', '/pesanan' + detailHash(order.id), 'cash-row')
  const caption = node('div', 'cash-lines')
  const state = order.completedAt
    ? 'Selesai ' + timestamp(order.completedAt)
    : labels[order.status] + ' · ' + dateLabel(order.neededOn)
  caption.append(
    textNode('strong', 'Lihat rincian pesanan'),
    textNode('p', order.reference + ' · ' + state),
  )
  details.append(caption)
  panel.append(details)
  return panel
}

function balancePanel(order: OrderDetail, data: PaymentHistory) {
  const side = node('div', 'stack')
  const panel = node('section', 'panel stack')
  panel.id = 'payment-summary'
  panel.append(textNode('h2', 'Rincian tagihan'))
  const values = node('dl', 'money-values')
  const cancelled = order.status === 'cancelled'
  const due = data.balanceIdr
  if (data.finalAmountIdr !== null) {
    amountLine(values, 'Total pesanan', money(data.finalAmountIdr))
    if (order.depositDueIdr && !cancelled)
      amountLine(values, 'DP disepakati', money(order.depositDueIdr))
    amountLine(values, cancelled ? 'Dana tersisa' : 'Sudah dibayar', signed(data.netPaidIdr))
    if (due !== null)
      amountLine(values, due < 0 ? 'Kelebihan bayar' : 'Sisa tagihan', money(Math.abs(due)), true)
    panel.append(values)
  }
  if (cancelled)
    panel.append(
      node(
        'p',
        'order-note',
        data.netPaidIdr > 0
          ? 'Tagihan ditutup. Cocokkan dana yang tersisa dan catat pengembalian setelah dana benar-benar dikirim.'
          : 'Tagihan ditutup. Tidak ada dana tersisa.',
      ),
    )
  else if (data.finalAmountIdr === null)
    panel.append(
      node(
        'p',
        'order-note',
        order.status === 'requested'
          ? 'Konfirmasi pesanan sebelum mencatat penerimaan.'
          : 'Pesanan ditutup tanpa tagihan.',
      ),
    )
  else if (data.paymentStatus === 'review')
    panel.append(
      node(
        'p',
        'order-note',
        'Periksa nominal dan mutasi merchant. Pilih transaksi asal untuk mencatat koreksi atau pengembalian.',
      ),
    )
  if (order.status === 'requested')
    panel.append(link('Periksa pesanan', '/pesanan' + detailHash(order.id), 'button'))
  panel.append(...paymentActions(order))
  const month = monthLabel(data.monthWib)
  if (data.total)
    panel.append(
      link(
        'Lihat laporan ' + month,
        '/laporan?period=' + data.monthWib,
        due === 0 ? 'button' : 'button outline',
      ),
    )
  side.append(panel)
  if (data.total) {
    const notice = node('div', 'notice')
    notice.append(
      textNode('strong', 'Kas bersih ' + month + ' · ' + signed(data.monthNetIdr)),
      textNode(
        'p',
        'Hanya transaksi pesanan ini pada bulan tersebut, termasuk koreksi dan pengembalian.',
      ),
    )
    side.append(notice)
  }
  return side
}

export function showHistory(
  target: HTMLElement,
  order: OrderDetail,
  data: PaymentHistory,
  refresh: () => void,
  message?: string,
) {
  const header = node('header', 'stack')
  const top = node('div', 'order-heading')
  const h1 = textNode('h1', 'Pembayaran')
  h1.tabIndex = -1
  top.append(
    link('← Semua pembayaran', '#', 'order-back'),
    button('Muat ulang', 'payment-refresh', refresh, true),
  )
  header.append(top, h1, textNode('p', 'Riwayat QRIS · ' + order.reference + ' · WIB'))
  const columns = node('div', 'payment-pair')
  columns.append(historyPanel(order, data), balancePanel(order, data))
  target.replaceChildren(header)
  if (message) {
    const status = node('p', 'notice payment-success', message)
    status.setAttribute('role', 'status')
    target.append(status)
  }
  target.append(banner(order, data), columns)
}
