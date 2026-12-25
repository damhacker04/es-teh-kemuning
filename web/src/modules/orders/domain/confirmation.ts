import { checkEligibility } from './eligibility'
import { OrderError, timeWib, type BusinessPolicies, type OrderInput, type Variant } from './types'

type KnownSize = Exclude<Variant['size'], 'pending'>

export interface StoredItem {
  id: string
  variantId: string
  productName: string
  size: Variant['size']
  volumeMl: number | null
  unitPriceIdr: number | null
  qty: number
  resolvedSize: KnownSize | null
  resolvedUnitPriceIdr: number | null
}

export interface Resolution {
  itemId: string
  size: KnownSize
  unitPriceIdr: number
}

type Basis = 'withShipping' | 'withoutShipping'
export interface Confirmation {
  version: number
  resolutions: Resolution[]
  shippingIdr: number
  adjustmentIdr: number
  adjustmentReason?: string
  depositDueIdr?: number | null
  depositBasis?: Basis
  finalAmountIdr?: number
  neededOn?: string
  neededTime?: string | null
}

type RequestSnapshot = Pick<OrderInput, 'neededOn' | 'neededTime' | 'purpose' | 'delivery'> & {
  policies: BusinessPolicies
  items: StoredItem[]
}

function checkAmount(value: number) {
  if (!Number.isSafeInteger(value)) throw new OrderError('Nilai rupiah di luar batas aman.')
  return value
}

// Pratinjau dan penyimpanan memakai dasar dan pembulatan rupiah yang sama.
export function depositRange(order: RequestSnapshot, input: Confirmation, final: number) {
  const basis = input.depositBasis ?? (input.shippingIdr === 0 ? 'withoutShipping' : null)
  if (!basis) throw new OrderError('Sepakati nominal dan dasar uang muka acara.')
  const base = basis === 'withShipping' ? final : final - input.shippingIdr
  const scaled = BigInt(base) * BigInt(order.policies.depositPercent)
  return { basis, floor: Number(scaled / 100n), ceil: Number((scaled + 99n) / 100n) }
}

export function validateDeposit(order: RequestSnapshot, input: Confirmation, final: number) {
  const amount = input.depositDueIdr ?? null
  if (amount !== null && (checkAmount(amount) < 0 || amount > final))
    throw new OrderError('Uang muka harus berada dalam nilai pesanan.')
  if (order.purpose !== 'acara') {
    if (input.depositBasis) throw new OrderError('Dasar persentase hanya untuk acara.')
    return { depositBasis: null, depositDueIdr: amount }
  }
  if (!amount) throw new OrderError('Sepakati nominal dan dasar uang muka acara.')
  const { basis, floor, ceil } = depositRange(order, input, final)
  const percent = order.policies.depositPercent
  if (amount !== floor && amount !== ceil)
    throw new OrderError(`Uang muka belum sesuai dengan ${percent}% dari dasar yang dipilih.`)
  return { depositBasis: basis, depositDueIdr: amount }
}

export function agreementTotals(order: RequestSnapshot, input: Confirmation, todayWib: string) {
  const { shippingIdr, adjustmentIdr, resolutions } = input
  if (checkAmount(shippingIdr) < 0 || (order.delivery === 'ambil' && shippingIdr !== 0))
    throw new OrderError('Ongkir harus nol untuk pengambilan dan tidak boleh negatif.')
  const adjustmentReason = input.adjustmentReason?.trim() || null
  if (checkAmount(adjustmentIdr) !== 0 && !adjustmentReason)
    throw new OrderError('Tuliskan alasan penyesuaian harga.')
  const pending = new Map(resolutions.map((line) => [line.itemId, line]))
  if (pending.size !== resolutions.length)
    throw new OrderError('Rincian varian diberikan dua kali.')

  let subtotal = 0,
    totalCups = 0,
    mediumCups = 0
  for (const item of order.items) {
    const solution = pending.get(item.id)
    if ((item.size === 'pending') !== Boolean(solution))
      throw new OrderError('Lengkapi hanya ukuran dan harga varian yang tertunda.')
    pending.delete(item.id)
    const price = solution?.unitPriceIdr ?? item.unitPriceIdr
    if (price === null || checkAmount(price) <= 0) throw new OrderError('Harga varian belum sah.')
    subtotal = checkAmount(subtotal + checkAmount(price * item.qty))
    totalCups += item.qty
    if ((solution?.size ?? item.size) === 'medium') mediumCups += item.qty
  }
  if (pending.size || !totalCups) throw new OrderError('Rincian tidak sesuai pesanan.')
  const neededOn = input.neededOn ?? order.neededOn
  const neededTime = input.neededTime === undefined ? (order.neededTime ?? null) : input.neededTime
  if (neededTime !== null && !timeWib.test(neededTime))
    throw new OrderError('Periksa jam pesanan dalam WIB.')
  const warnings = checkEligibility(
    { ...order, neededOn },
    { totalCups, mediumCups },
    todayWib,
    order.policies,
  )
  const beforeShipping = checkAmount(subtotal + adjustmentIdr)
  const finalAmountIdr = checkAmount(beforeShipping + shippingIdr)
  if (
    beforeShipping < 0 ||
    finalAmountIdr <= 0 ||
    (input.finalAmountIdr !== undefined && input.finalAmountIdr !== finalAmountIdr)
  )
    throw new OrderError('Total harus sesuai rincian, penyesuaian dan ongkir.')
  return {
    neededOn,
    neededTime,
    shippingIdr,
    adjustmentIdr,
    adjustmentReason,
    finalAmountIdr,
    resolutions,
    warnings,
  }
}

export function agreement(order: RequestSnapshot, input: Confirmation, todayWib: string) {
  const terms = agreementTotals(order, input, todayWib)
  return { ...terms, ...validateDeposit(order, input, terms.finalAmountIdr) }
}

export type Agreement = ReturnType<typeof agreement>
