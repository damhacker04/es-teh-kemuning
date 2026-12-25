import type { OrderDetail, PaymentReader, PaymentEntry } from '../../../contracts/order-view'
import { money, textNode } from '../../shared/display'
import { adminRequest } from '../api'
import { button, labels, node, problem, ready, timestamp } from './presentation'

type Ledger = Awaited<ReturnType<PaymentReader['history']>>
const paymentLabel = {
  deposit: 'DP diterima',
  settlement: 'Pelunasan',
  refund: 'Pengembalian dana',
  adjustment: 'Koreksi pembayaran',
}

function paymentTitle(payment: PaymentEntry) {
  return (
    paymentLabel[payment.type] +
    ' · ' +
    (payment.amountIdr < 0 ? '−' : '') +
    money(Math.abs(payment.amountIdr))
  )
}

export function orderHistory(order: OrderDetail, signal: AbortSignal) {
  const panel = node('section', 'panel stack order-log')
  panel.id = 'order-history'
  const list = document.createElement('ol')
  const message = node('p', 'history-message')
  message.setAttribute('role', 'status')
  const entries = new Map<number, PaymentEntry>()
  const legacy: PaymentEntry[] = []
  const more = button('Lihat pembayaran lainnya', 'history-more', () => void load(page), true)
  more.hidden = true
  panel.append(textNode('h2', 'Riwayat'), list, message, more)
  let page = 1
  function line(title: string, when: number, actor?: string | null, note?: string | null) {
    const row = document.createElement('li')
    const body = node('div', 'history-body')
    body.append(textNode('strong', title))
    if (actor) body.append(textNode('small', actor))
    if (note) body.append(textNode('p', note))
    row.append(body, textNode('time', timestamp(when)))
    list.append(row)
  }
  function render() {
    list.replaceChildren()
    for (const [index, event] of order.history.entries()) {
      const payment = entries.get(event.version)
      if (payment) {
        line(paymentTitle(payment), event.createdAt, event.actor, payment.reason)
        continue
      }
      // Pencatatan pembayaran menaikkan versi tanpa mengubah tahap produksi.
      const sameStatus = order.history[index + 1]?.status === event.status
      const title =
        event.status === 'requested'
          ? 'Permintaan masuk'
          : event.status === 'ready'
            ? ready(order.delivery)
            : labels[event.status]
      line(
        sameStatus ? (event.reason ?? 'Pembaruan pesanan') : title,
        event.createdAt,
        event.actor ?? 'Pelanggan',
        sameStatus ? null : event.reason,
      )
    }
    for (const payment of legacy)
      line(paymentTitle(payment), payment.recordedAt, null, payment.reason)
  }
  async function load(n: number) {
    more.disabled = true
    message.textContent = 'Memuat rincian pembayaran…'
    try {
      const data = await adminRequest<Ledger>(
        '/api/orders/' + order.id + '/payments?limit=50&page=' + n,
        { signal },
      )
      if (signal.aborted) return
      if (data.version !== order.version) {
        message.textContent =
          'Pembayaran atau pesanan berubah. Muat ulang pesanan untuk melihat data terbaru.'
        more.hidden = true
        return
      }
      for (const entry of data.payments) {
        if (entry.version === null) legacy.push(entry)
        else entries.set(entry.version, entry)
      }
      render()
      page = n + 1
      more.hidden = n * data.limit >= data.total
      message.textContent = more.hidden
        ? ''
        : 'Nominal ditampilkan untuk ' + entries.size + ' pembayaran terbaru.'
      more.textContent = 'Lihat pembayaran lainnya'
    } catch (error) {
      if (signal.aborted) return
      more.hidden = false
      more.textContent = 'Coba lagi'
      message.textContent = 'Rincian pembayaran belum tersedia. ' + problem(error)
    }
    more.disabled = false
  }
  render()
  if (order.finalAmountIdr !== null) void load(page)
  return panel
}
