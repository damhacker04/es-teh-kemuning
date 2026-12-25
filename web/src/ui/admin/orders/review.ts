import type { OrderDetail, Transition, Header } from '../../../contracts/order-view'
import { closesWithoutDelivery, transitionWarnings } from '../../../modules/orders/domain/status'
import { element } from '../../shared/display'
import { adminRequest, AdminError, protectDraft } from '../api'
import { paymentValues } from './detail'
import { actions, progress } from './workflow'
import { dateLabel, labels, clock, method } from './presentation'

export function startReview(
  order: OrderDetail,
  status: Transition['status'],
  signal: AbortSignal,
  back: () => void,
  done: (message?: string) => void,
) {
  const closing = closesWithoutDelivery(status)
  const title = actions(order)[status]
  element('review-title').textContent = title + '?'
  element('review-reference').textContent = [
    order.reference,
    method(order.delivery),
    dateLabel(order.neededOn),
    order.neededTime ? clock(order.neededTime) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  element('review-heading').textContent = closing ? 'Alasan penutupan' : 'Periksa pesanan'
  element('review-prompt').textContent = progress(order, status)
  const warning = transitionWarnings(order, status)
  if (closing) warning.unshift('Pesanan yang sudah ditutup tidak bisa dibuka kembali.')
  else if (order.paymentStatus === 'review') warning.push('Saldo pembayaran perlu ditinjau.')
  else if (warning.length) warning.push('Perubahan status ini tidak melunasi tagihan.')
  const message = element('review-warning')
  message.hidden = !warning.length
  message.textContent = warning.join(' ')
  const form = element<HTMLFormElement>('transition-form')
  const reason = element<HTMLTextAreaElement>('transition-reason')
  element('review-reason').hidden = !closing
  reason.required = closing
  if (closing) element('review-payment-title').textContent = 'Dana diterima'
  element('review-payments').replaceWith(paymentValues(order))
  const submit = element<HTMLButtonElement>('transition-submit')
  const cancel = element<HTMLButtonElement>('transition-back')
  const previous = element<HTMLButtonElement>('review-back')
  const reload = element<HTMLButtonElement>('order-reload')
  const error = element('transition-error')
  submit.textContent = title
  cancel.textContent = closing ? 'Pertahankan pesanan' : 'Kembali'
  previous.onclick = cancel.onclick = back
  reload.onclick = back
  let writing = false
  const dirty = () => writing || !!reason.value.trim()
  protectDraft(dirty, signal)
  function validate() {
    submit.disabled = writing || !reload.hidden || (closing && !reason.value.trim())
  }
  validate()
  reason.oninput = validate
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (submit.disabled || writing || signal.aborted) return
    writing = reason.disabled = previous.disabled = cancel.disabled = true
    validate()
    submit.textContent = 'Menyimpan…'
    error.hidden = true
    const body: Transition = {
      status,
      version: order.version,
      ...(closing && { reason: reason.value.trim() }),
    }
    try {
      const result = await adminRequest<Header & { warnings: string[] }>(
        '/api/orders/' + order.id + '/transitions',
        { method: 'POST', body, signal },
      )
      if (
        result.id !== order.id ||
        result.status !== status ||
        result.version !== order.version + 1
      )
        throw new AdminError(0, '')
      if (signal.aborted) return
      done(['Status diperbarui menjadi “' + labels[status] + '”.', ...result.warnings].join(' '))
    } catch (cause) {
      if (signal.aborted) return
      const code = cause instanceof AdminError ? cause.status : 0
      const uncertain = code === 0 || code >= 500 || code === 408
      reload.hidden = !(uncertain || code === 404 || code === 409)
      error.hidden = false
      error.textContent = uncertain
        ? 'Hasil perubahan belum diketahui. Muat ulang dan periksa riwayat sebelum melanjutkan.'
        : (cause as AdminError).message
      writing = previous.disabled = cancel.disabled = false
      reason.disabled = false
      reason.readOnly = !reload.hidden
      submit.textContent = title
      validate()
      error.focus()
    }
  }
  return dirty
}
