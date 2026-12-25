import { normalizeOrder } from './cart'
import { checkEligibility } from './eligibility'
import {
  OrderError,
  type BusinessPolicies,
  type OrderInput,
  type Quote,
  type Variant,
} from './types'

export function quoteOrder(
  input: OrderInput,
  variants: readonly Variant[],
  todayWib: string,
  policies?: BusinessPolicies,
): Quote {
  const order = normalizeOrder(input)
  const byId = new Map(variants.map((variant) => [variant.id, variant]))
  const items: Quote['items'] = []
  let totalCups = 0
  let mediumCups = 0
  let pendingCups = 0
  let subtotalIdr = 0

  for (const { variantId, qty } of order.items) {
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

  const warnings = checkEligibility(order, { totalCups, mediumCups }, todayWib, policies)
  if (pendingCups) {
    warnings.push(
      `${pendingCups} cup menunggu konfirmasi ukuran dan harga, belum termasuk subtotal.`,
    )
  }
  return {
    items,
    totalCups,
    mediumCups,
    subtotalIdr: pendingCups === totalCups ? null : subtotalIdr,
    warnings,
  }
}
