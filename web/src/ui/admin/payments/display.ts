import type { PaymentType } from '../../../modules/payments/domain/ledger'
import { money, textNode } from '../../shared/display'
import { button, node } from '../orders/presentation'

export const names: Record<PaymentType, string> = {
  deposit: 'Uang muka',
  settlement: 'Pelunasan',
  refund: 'Pengembalian dana',
  adjustment: 'Koreksi pembayaran',
}

export function signed(amount: number) {
  return (amount < 0 ? '−' : '') + money(Math.abs(amount))
}

export function monthLabel(month: string) {
  return new Date(month + '-01T00:00:00Z').toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })
}

export function icon(name = 'credit-card') {
  const image = new Image(20, 20)
  image.alt = ''
  image.src = '/brand/' + name + '.svg'
  return image
}

export function amountLine(box: HTMLElement, label: string, value: string, strong = false) {
  const row = node('div', strong ? 'money-total' : '')
  row.append(textNode('dt', label), textNode('dd', value))
  box.append(row)
}

export function entryContent(title: string, value: number, time: string, ref: string | null) {
  const lines = node('div', 'cash-lines')
  const headline = node('div', 'cash-line')
  headline.append(
    textNode('strong', title),
    node('strong', value < 0 ? 'cash-debit' : 'cash-credit', signed(value)),
  )
  lines.append(headline, textNode('p', time))
  if (ref) lines.append(textNode('small', ref))
  return lines
}

type Page = { total: number; page: number; limit: number }
export function pager(
  box: HTMLElement,
  prefix: string,
  data: Page,
  change: (page: number) => void,
) {
  if (data.total <= data.limit) return
  const row = node('div', 'cash-pager')
  const prev = button('Sebelumnya', prefix + '-prev', () => change(data.page - 1), true)
  const next = button('Berikutnya', prefix + '-next', () => change(data.page + 1), true)
  prev.disabled = data.page <= 1
  next.disabled = data.page * data.limit >= data.total
  row.append(prev, textNode('span', data.page + ' / ' + Math.ceil(data.total / data.limit)), next)
  box.append(row)
}
