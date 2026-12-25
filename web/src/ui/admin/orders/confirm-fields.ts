import type { OrderDetail } from '../../../contracts/order-view'
import type { Confirmation, Resolution } from '../../../modules/orders/domain/confirmation'
import { OrderError } from '../../../modules/orders/domain/types'
import { element, money, textNode } from '../../shared/display'
import { cupArt, sizeLabels, sizes, unitPrice } from '../product-form'
import { method } from './presentation'

export class FieldError extends OrderError {
  constructor(
    readonly field: HTMLElement,
    message: string,
  ) {
    super(message)
  }
}

export const input = (id: string) => element<HTMLInputElement>('confirm-' + id)
export const select = (id: string) => element<HTMLSelectElement>('confirm-' + id)

export function showRequest(order: OrderDetail) {
  const event = order.purpose === 'acara'
  const delivery = order.delivery === 'antar'
  element('confirm-context').textContent = [
    order.reference,
    event ? 'Acara' : 'Pesanan biasa',
    method(order.delivery),
  ].join(' · ')
  input('date').value = order.neededOn
  input('time').value = order.neededTime ?? ''
  element('confirm-delivery').hidden = !delivery
  input('shipping').disabled = !delivery
  if (!delivery) input('shipping').value = '0'
  element('confirm-deposit-field').hidden = event
  if (event)
    element('confirm-dp-label').textContent = 'DP acara · ' + order.policies.depositPercent + '%'
  if (order.notes) {
    const notes = element('confirm-notes')
    notes.hidden = false
    notes.querySelector('p')!.textContent = order.notes
  }

  const items = element('confirm-items')
  const template = element<HTMLTemplateElement>('confirm-choice')
  let index = 0
  for (const item of order.items) {
    const row = document.createElement('div')
    const image = new Image(52, 64)
    image.src = cupArt(item.variantId)
    image.alt = ''
    const name = textNode('strong', item.productName)
    const detail = document.createElement('div')
    const volume = item.volumeMl ? ' ' + item.volumeMl + ' ml' : ''
    const info =
      item.size === 'pending'
        ? item.qty + ' cup · Tentukan ukuran dan harga'
        : item.qty + ' × ' + money(item.unitPriceIdr) + ' · ' + sizeLabels[item.size] + volume
    detail.append(name, textNode('p', info))
    row.append(image, detail)
    if (item.size === 'pending') {
      const controls = template.content.cloneNode(true) as DocumentFragment
      const size = controls.querySelector('select')!
      const price = controls.querySelector('input')!
      size.id = 'confirm-size-' + index
      price.id = 'confirm-price-' + index
      size.setAttribute('aria-label', 'Ukuran ' + item.productName)
      price.setAttribute('aria-label', 'Harga per cup ' + item.productName + ' (Rp)')
      row.append(controls)
      index++
    }
    items.append(row)
  }
}

function resolutions(order: OrderDetail): Resolution[] {
  return order.items
    .filter((item) => item.size === 'pending')
    .map((item, index) => {
      const field = select('size-' + index)
      const size = sizes.find((size) => field.value === size)
      if (!size) throw new FieldError(field, 'Pilih ukuran ' + item.productName + '.')
      const price = input('price-' + index)
      const unitPriceIdr = unitPrice(price.value)
      if (unitPriceIdr === null)
        throw new FieldError(price, 'Isi harga per cup antara Rp1 dan Rp100.000.000.')
      return { itemId: item.id, size, unitPriceIdr }
    })
}

export function amount(field: HTMLInputElement, label: string) {
  const text = field.value.trim()
  const value = Number(text.replaceAll('.', ''))
  if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(text) || !Number.isSafeInteger(value)) {
    throw new FieldError(field, 'Isi ' + label + ' dalam rupiah utuh. Contoh 5.000.')
  }
  return value
}

export function readTerms(order: OrderDetail, today: string): Confirmation {
  const date = input('date')
  date.min = today
  if (!date.validity.valid) throw new FieldError(date, 'Pilih tanggal hari ini atau setelahnya.')
  const time = input('time')
  if (!time.validity.valid) throw new FieldError(time, 'Lengkapi jam dan menit atau kosongkan jam.')
  const terms: Confirmation = {
    version: order.version,
    neededOn: date.value,
    neededTime: time.value || null,
    resolutions: resolutions(order),
    shippingIdr: order.delivery === 'antar' ? amount(input('shipping'), 'ongkir') : 0,
    adjustmentIdr: 0,
  }
  const kind = select('adjustment-kind').value
  if (kind !== 'none') {
    const field = input('adjustment')
    const change = amount(field, 'penyesuaian')
    if (!change)
      throw new FieldError(field, 'Isi nominal lebih dari nol atau pilih tanpa penyesuaian.')
    const reason = element<HTMLTextAreaElement>('confirm-reason')
    if (!reason.value.trim()) throw new FieldError(reason, 'Tuliskan alasan penyesuaian harga.')
    terms.adjustmentIdr = kind === 'subtract' ? -change : change
    terms.adjustmentReason = reason.value.trim()
  }
  return terms
}
