import { MutationError } from '../../../shared/errors'

export type PaymentType = 'deposit' | 'settlement' | 'refund' | 'adjustment'
export interface PaymentInput {
  version: number
  type: PaymentType
  merchantVerified: true
  amountIdr: number
  paidAt: number
  merchantReference?: string
  reason?: string
  relatedPaymentId?: string
}

export interface PaymentTarget {
  type: PaymentType
  paidAt: number
  correctedIdr: number
  refundableIdr: number
}

export function acceptsReceipt(status: string) {
  return ['confirmed', 'preparing', 'ready', 'completed'].includes(status)
}

export function checkPayment(
  input: PaymentInput,
  order: { status: string; netPaidIdr: number },
  target: PaymentTarget | null,
  now: number,
) {
  const { type, amountIdr, paidAt } = input
  if (!input.merchantVerified)
    throw new MutationError(422, 'Periksa mutasi merchant terlebih dahulu.')
  if (
    !Number.isSafeInteger(amountIdr) ||
    !amountIdr ||
    !Number.isSafeInteger(order.netPaidIdr + amountIdr)
  ) {
    throw new MutationError(422, 'Masukkan nominal rupiah bulat dalam batas aman.')
  }
  if (!Number.isSafeInteger(paidAt) || paidAt <= 0 || paidAt > now) {
    throw new MutationError(422, 'Periksa waktu transaksi merchant.')
  }
  if (type === 'deposit' || type === 'settlement') {
    if (!acceptsReceipt(order.status))
      throw new MutationError(409, 'Status pesanan tidak menerima pembayaran.')
    if (amountIdr < 0 || !input.merchantReference?.trim() || input.relatedPaymentId) {
      throw new MutationError(
        422,
        'Penerimaan memerlukan nominal positif dan referensi merchant baru.',
      )
    }
    return
  }
  if (!input.reason?.trim() || !target || target.type === 'adjustment' || paidAt < target.paidAt) {
    throw new MutationError(422, 'Periksa alasan, waktu dan transaksi asli pada pesanan ini.')
  }
  if (type === 'refund' && (target.type === 'refund' || amountIdr > 0)) {
    throw new MutationError(422, 'Pengembalian harus negatif dan merujuk ke penerimaan.')
  }
  if (target.type === 'refund' && target.correctedIdr + amountIdr > 0) {
    throw new MutationError(422, 'Koreksi melebihi nominal pengembalian.')
  }
  const remaining = target.refundableIdr + amountIdr
  if (
    remaining < 0 ||
    !Number.isSafeInteger(remaining) ||
    (type === 'adjustment' && !Number.isSafeInteger(target.correctedIdr + amountIdr))
  ) {
    throw new MutationError(422, 'Nominal melampaui sisa dana transaksi terkait.')
  }
}
