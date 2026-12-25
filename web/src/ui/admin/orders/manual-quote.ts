import { quoteItems, quoteOrder } from '../../../modules/orders/domain/quote'
import {
  OrderError,
  type BusinessPolicies,
  type OrderInput,
  type Variant,
} from '../../../modules/orders/domain/types'
import { element, money, textNode } from '../../shared/display'

export interface ManualCatalog {
  variants: Variant[]
  policies: BusinessPolicies
  catalogVersion: number
  policyVersion: number
}

// Tetap tampilkan subtotal ketika tanggal atau syarat jumlah belum terpenuhi.
// Uang muka baru disepakati ketika pesanan dikonfirmasi.
export function previewManual(order: OrderInput, catalog: ManualCatalog, today: string) {
  const { variants, policies } = catalog
  const count = element('manual-count')
  const amount = element('manual-subtotal')
  const label = element('manual-subtotal-label')
  const total = element('manual-total')
  const deposit = element('manual-dp-row')
  const warnings = element('manual-warnings')
  count.textContent = 'Pilih minuman untuk menghitung total.'
  amount.textContent = total.textContent = '—'
  label.textContent = 'Total pesanan'
  deposit.hidden = warnings.hidden = true
  warnings.replaceChildren()

  try {
    if (order.items.some((item) => !item.variantId)) return
    const { totalCups, mediumCups, subtotalIdr, pendingCups } = quoteItems(order.items, variants)
    count.textContent = `${totalCups} cup · ${mediumCups} Medium`
    if (pendingCups) {
      label.textContent = 'Subtotal sementara'
      count.textContent += ` · ${pendingCups} menunggu harga`
    }
    amount.textContent = money(subtotalIdr)
    total.textContent = pendingCups ? 'Menunggu harga' : money(subtotalIdr)
    if (order.purpose === 'acara') {
      deposit.hidden = false
      const percent = policies.depositPercent
      element('manual-dp-label').textContent = `Perkiraan DP ${percent}%`
      element('manual-dp').textContent =
        pendingCups || subtotalIdr === null ? '—' : money(Math.round((subtotalIdr * percent) / 100))
    }

    if (!order.neededOn) return
    const quote = quoteOrder(order, variants, today, policies)
    warnings.replaceChildren(...quote.warnings.map((message) => textNode('li', message)))
    warnings.hidden = !quote.warnings.length
  } catch (error) {
    if (!(error instanceof OrderError)) throw error
    return error.message
  }
}
