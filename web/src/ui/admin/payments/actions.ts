import type { OrderDetail } from '../../../contracts/order-view'
import { acceptsReceipt } from '../../../modules/payments/domain/ledger'
import { link } from '../orders/presentation'

export function ledgerUrl(id: string, page = 1) {
  return '/pembayaran#detail/' + encodeURIComponent(id) + (page > 1 ? '/' + page : '')
}
export function receiptOptions(order: OrderDetail) {
  const active = acceptsReceipt(order.status) && order.balanceIdr !== null
  const canPay = active && (order.balanceIdr ?? 0) > 0
  return {
    deposit: canPay && (order.depositDueIdr ?? 0) > order.netPaidIdr,
    settlement: canPay,
    additional: active && !canPay,
  }
}

// Gunakan tindakan yang sama dari rincian pesanan dan riwayat pembayaran.
export function paymentActions(order: OrderDetail, fromOrder = false) {
  const links: HTMLAnchorElement[] = []
  const choices = receiptOptions(order)
  const id = encodeURIComponent(order.id)
  if (choices.deposit) {
    const deposit = link('Catat uang muka', '/pembayaran#deposit/' + id, 'button')
    deposit.id = 'record-deposit'
    links.push(deposit)
  }
  if (choices.settlement) {
    const settle = link(
      'Catat pelunasan',
      '/pembayaran#settlement/' + id,
      choices.deposit ? 'button outline' : 'button',
    )
    settle.id = 'record-settlement'
    links.push(settle)
  }
  if (fromOrder && order.finalAmountIdr !== null) {
    const view = link('Periksa pembayaran', ledgerUrl(order.id), 'button outline')
    view.id = 'view-payments'
    links.push(view)
  }
  if (!fromOrder && choices.additional) {
    const extra = link(
      'Catat penerimaan tambahan',
      '/pembayaran#additional/' + id,
      'button outline',
    )
    extra.id = 'record-additional'
    links.push(extra)
  }
  return links
}
