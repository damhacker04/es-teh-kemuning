import type { OrderDetail } from '../../../contracts/order-view'
import {
  agreementTotals,
  depositRange,
  validateDeposit,
  type Confirmation,
} from '../../../modules/orders/domain/confirmation'
import { OrderError } from '../../../modules/orders/domain/types'
import { wibDay } from '../../../shared/wib'
import { element, money, textNode } from '../../shared/display'
import { AdminError, adminRequest, protectDraft } from '../api'
import { serverNow } from '../session'
import { amount, FieldError, input, readTerms, select, showRequest } from './confirm-fields'

function requiredField(id: string, visible: boolean) {
  element('confirm-' + id + '-field').hidden = !visible
  element<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('confirm-' + id).disabled =
    !visible
}

function readDeposit(order: OrderDetail, terms: Confirmation, total: number) {
  const basis = select('basis')
  const includeFee = order.purpose === 'acara' && terms.shippingIdr > 0
  requiredField('basis', includeFee)
  if (!includeFee) basis.value = ''
  if (order.purpose === 'biasa') {
    requiredField('rounding', false)
    const field = input('deposit')
    return field.value.trim() ? amount(field, 'DP') : null
  }
  if (includeFee) {
    if (basis.value !== 'withShipping' && basis.value !== 'withoutShipping') {
      requiredField('rounding', false)
      throw new FieldError(basis, 'Pilih apakah DP termasuk ongkir.')
    }
    terms.depositBasis = basis.value
  }
  const { floor, ceil } = depositRange(order, terms, total)
  const fractional = floor !== ceil && floor > 0
  requiredField('rounding', fractional)
  if (!ceil)
    throw new FieldError(basis, 'Dasar DP nol. Periksa potongan atau pilih termasuk ongkir.')
  if (!fractional) return ceil
  element('confirm-floor').textContent = 'Ke bawah · ' + money(floor)
  element('confirm-ceil').textContent = 'Ke atas · ' + money(ceil)
  const rounding = select('rounding')
  if (!rounding.value) throw new FieldError(rounding, 'Pilih pembulatan DP sesuai kesepakatan.')
  return rounding.value === 'floor' ? floor : ceil
}

function preview(order: OrderDetail) {
  const adjusted = select('adjustment-kind').value !== 'none'
  requiredField('adjustment', adjusted)
  requiredField('reason', adjusted)
  element('confirm-change').hidden = !adjusted
  const warnings = element('confirm-warnings')
  const today = wibDay(new Date(serverNow() * 1000)).date
  let terms, totals
  element('confirm-dp-total').textContent = '—'
  try {
    terms = readTerms(order, today)
    totals = agreementTotals(order, terms, today)
  } catch (cause) {
    requiredField('basis', false)
    requiredField('rounding', false)
    warnings.hidden = true
    for (const id of ['subtotal', 'fee', 'delta', 'total']) {
      element('confirm-' + id).textContent = '—'
    }
    throw cause
  }
  const { finalAmountIdr, warnings: notices } = totals
  terms.finalAmountIdr = finalAmountIdr
  element('confirm-subtotal').textContent = money(
    finalAmountIdr - terms.shippingIdr - terms.adjustmentIdr,
  )
  element('confirm-fee').textContent = money(terms.shippingIdr)
  element('confirm-delta').textContent =
    (terms.adjustmentIdr < 0 ? '−' : '+') + money(Math.abs(terms.adjustmentIdr))
  element('confirm-total').textContent = money(finalAmountIdr)
  warnings.replaceChildren(...notices.map((message) => textNode('li', message)))
  warnings.hidden = !notices.length

  terms.depositDueIdr = readDeposit(order, terms, finalAmountIdr)
  try {
    validateDeposit(order, terms, finalAmountIdr)
  } catch (cause) {
    if (order.purpose === 'biasa' && cause instanceof OrderError)
      throw new FieldError(input('deposit'), cause.message)
    throw cause
  }
  element('confirm-dp-total').textContent = money(terms.depositDueIdr ?? 0)
  return terms
}

export function startConfirm(
  order: OrderDetail,
  signal: AbortSignal,
  done: (message: string) => void,
  reload: () => void,
) {
  if (signal.aborted) return () => false
  const form = element<HTMLFormElement>('confirm-form')
  const agreed = input('agreed')
  const save = element<HTMLButtonElement>('confirm-save')
  const retry = element<HTMLButtonElement>('confirm-reload')
  const error = element('confirm-error')
  const dirty = () => changed
  let changed = false
  let invalid: HTMLElement | undefined
  function lock(locked: boolean) {
    for (const group of form.querySelectorAll('fieldset')) group.disabled = locked
  }
  function clearError() {
    invalid?.removeAttribute('aria-invalid')
    invalid?.removeAttribute('aria-errormessage')
    invalid = undefined
    error.hidden = true
    error.textContent = ''
    retry.before(error)
  }
  function report(message: string, field?: HTMLElement, focus = true) {
    field?.closest('label')?.append(error)
    error.textContent = message
    error.hidden = false
    invalid = field
    field?.setAttribute('aria-invalid', 'true')
    field?.setAttribute('aria-errormessage', error.id)
    if (focus) (field ?? error).focus()
  }
  function review(submit = false) {
    clearError()
    try {
      const terms = preview(order)
      if (submit && !agreed.checked) {
        throw new FieldError(agreed, 'Centang persetujuan pelanggan sebelum mengonfirmasi pesanan.')
      }
      return terms
    } catch (cause) {
      if (!(cause instanceof OrderError)) throw cause
      if (submit || (cause instanceof FieldError && cause.field === input('date') && !changed))
        report(cause.message, cause instanceof FieldError ? cause.field : undefined, submit)
    }
  }
  showRequest(order)
  review()
  protectDraft(dirty, signal)
  form.addEventListener(
    'input',
    (event) => {
      changed = true
      if (event.target !== agreed) {
        agreed.checked = false
        if (event.target !== select('rounding')) select('rounding').value = ''
      }
      review()
    },
    { signal },
  )

  retry.addEventListener(
    'click',
    () => {
      if (!window.confirm('Tinggalkan isian dan periksa data pesanan terbaru?')) return
      changed = false
      reload()
    },
    { signal },
  )

  form.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault()
      if (save.matches(':disabled')) return
      const body = review(true)
      if (!body) return
      lock(true)
      form.setAttribute('aria-busy', 'true')
      save.textContent = 'Menyimpan…'
      try {
        const result = await adminRequest<{ id: string; status: string }>(
          '/api/orders/' + encodeURIComponent(order.id) + '/confirm',
          { method: 'POST', body, signal },
        )
        if (result.id !== order.id || result.status !== 'confirmed') throw new AdminError(0, '')
      } catch (cause) {
        if (signal.aborted) return
        form.removeAttribute('aria-busy')
        save.textContent = 'Konfirmasi pesanan'
        agreed.checked = false
        const status = cause instanceof AdminError ? cause.status : 0
        // Jangan kirim ulang bila konfirmasi mungkin sudah tersimpan atau versinya berubah.
        if (!status || status >= 500 || [404, 408, 409].includes(status)) {
          retry.hidden = false
          const message =
            status === 409 || status === 404
              ? 'Data pesanan sudah berubah. Periksa pesanan terbaru.'
              : 'Hasil konfirmasi belum diketahui. Periksa pesanan sebelum mencoba lagi.'
          report(message)
        } else {
          lock(false)
          report(cause instanceof AdminError ? cause.message : 'Konfirmasi gagal.')
        }
        return
      }
      if (signal.aborted) return
      changed = false
      done('Pesanan ' + order.reference + ' sudah dikonfirmasi.')
    },
    { signal },
  )
  return dirty
}
