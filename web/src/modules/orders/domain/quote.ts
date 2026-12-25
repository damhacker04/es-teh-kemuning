import { mergeItems, normalizeOrder } from './cart'
import { checkEligibility } from './eligibility'
import {
  OrderError,
  type BusinessPolicies,
  type Item,
  type OrderInput,
  type Quote,
  type Variant,
} from './types'

// Pratinjau keranjang dan pengesahan server memakai perhitungan yang sama.
export function quoteItems(items: readonly Item[], variants: readonly Variant[]) {
  return priceItems(mergeItems(items), variants)
}

function priceItems(lines: readonly Item[], variants: readonly Variant[]) {
  const byId = new Map(variants.map((variant) => [variant.id, variant]))
  const items: Quote['items'] = []
  let totalCups = 0
  let mediumCups = 0
  let pendingCups = 0
  let subtotalIdr = 0

  for (const { variantId, qty } of lines) {
    const variant = byId.get(variantId)
    if (!variant) throw new OrderError('Varian tidak tersedia. Periksa kembali pilihan minuman.')
    const { size, volumeMl, unitPriceIdr } = variant
    items.push({ ...variant, qty })
    totalCups += qty
    if (size === 'pending') {
      if (unitPriceIdr !== null || volumeMl !== null) {
        throw new OrderError('Ukuran dan harga varian tertunda belum dapat digunakan.')
      }
      pendingCups += qty
      continue
    }
    if (
      unitPriceIdr === null ||
      !Number.isSafeInteger(unitPriceIdr) ||
      unitPriceIdr <= 0 ||
      volumeMl === null ||
      !Number.isSafeInteger(volumeMl) ||
      volumeMl <= 0
    ) {
      throw new OrderError('Ukuran atau harga katalog tidak valid.')
    }
    if (size === 'medium') mediumCups += qty
    const amount = qty * unitPriceIdr
    if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(subtotalIdr + amount)) {
      throw new OrderError('Nilai pesanan melampaui batas perhitungan.')
    }
    subtotalIdr += amount
  }

  return {
    items,
    totalCups,
    mediumCups,
    subtotalIdr: pendingCups === totalCups ? null : subtotalIdr,
    pendingCups,
  }
}

export function quoteOrder(
  input: OrderInput,
  variants: readonly Variant[],
  todayWib: string,
  policies?: BusinessPolicies,
): Quote {
  const order = normalizeOrder(input)
  const { pendingCups, ...quote } = priceItems(order.items, variants)
  const warnings = checkEligibility(order, quote, todayWib, policies)
  if (pendingCups) {
    warnings.push(
      `${pendingCups} cup menunggu konfirmasi ukuran dan harga, belum termasuk subtotal.`,
    )
  }
  return { ...quote, warnings }
}
