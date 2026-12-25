import type { OrderDetail, PaymentEntry } from '../../../contracts/order-view'
import { paymentBalance } from '../../../modules/payments/domain/balance'
import {
  acceptsReceipt,
  checkPayment,
  type PaymentInput,
  type PaymentType,
} from '../../../modules/payments/domain/ledger'
import { wibEpoch } from '../wib-time'

type Order = Pick<OrderDetail, 'id' | 'version' | 'status' | 'netPaidIdr' | 'finalAmountIdr'>
type Source = Pick<
  PaymentEntry,
  'id' | 'orderId' | 'type' | 'merchantReference' | 'paidAt' | 'correctedIdr' | 'availableIdr'
>

interface Fields {
  amount: string
  reference: string
  reason: string
  time: string
  verified: boolean
}

export class PaymentFieldError extends Error {
  constructor(
    readonly field: keyof Fields,
    message: string,
  ) {
    super(message)
  }
}

function rupiah(input: string) {
  const value = input.trim()
  const number = Number(value.replaceAll('.', ''))
  if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(value) || !Number.isSafeInteger(number))
    throw new PaymentFieldError('amount', 'Masukkan rupiah bulat, misalnya 125.000.')
  return number
}

// Pengelola memasukkan nominal sebenarnya tanpa tanda. Koreksi memperbarui
// selisih dari nilai setelah koreksi terakhir, terpisah dari pengembalian.
export function previewPayment(
  order: Order,
  type: PaymentType,
  source: Source | null,
  amount: string,
) {
  const receipt = type === 'deposit' || type === 'settlement'
  if (
    receipt
      ? source || !acceptsReceipt(order.status)
      : !source ||
        source.orderId !== order.id ||
        source.type === 'adjustment' ||
        source.availableIdr === null ||
        (type === 'refund' && source.type === 'refund')
  )
    throw new PaymentFieldError('amount', 'Periksa kembali pesanan dan transaksi asal.')

  const value = rupiah(amount)
  if (!value && type !== 'adjustment')
    throw new PaymentFieldError('amount', 'Isi nominal lebih dari nol.')
  let delta = type === 'refund' ? -value : value
  if (type === 'adjustment' && source) {
    const actual = source.type === 'refund' ? -value : value
    delta = actual - source.correctedIdr
  }
  if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(order.netPaidIdr + delta))
    throw new PaymentFieldError('amount', 'Nominal di luar batas perhitungan.')
  if (source && source.availableIdr !== null && source.availableIdr + delta < 0)
    throw new PaymentFieldError('amount', 'Nominal melampaui sisa dana transaksi asal.')
  const balance = paymentBalance(
    order.finalAmountIdr,
    order.netPaidIdr + delta,
    acceptsReceipt(order.status),
  )
  return { delta, ...balance }
}

export function paymentInput(
  order: Order,
  type: PaymentType,
  source: Source | null,
  fields: Fields,
  now: number,
): PaymentInput {
  const { delta } = previewPayment(order, type, source, fields.amount)
  if (!delta)
    throw new PaymentFieldError('amount', 'Nominal sebenarnya masih sama dengan catatan terakhir.')

  const reference = fields.reference.trim()
  if (!source && !reference)
    throw new PaymentFieldError('reference', 'Isi referensi transaksi dari aplikasi merchant.')
  if (reference && !/^[A-Za-z0-9_.:/+#-]{1,120}$/.test(reference))
    throw new PaymentFieldError(
      'reference',
      'Gunakan maksimal 120 karakter berupa huruf, angka atau tanda _ . : / + # - tanpa spasi.',
    )
  const merchantReference = reference.toUpperCase()
  if (merchantReference && merchantReference === source?.merchantReference?.trim().toUpperCase())
    throw new PaymentFieldError(
      'reference',
      'Gunakan referensi baru atau kosongkan jika tidak ada.',
    )

  const paidAt = wibEpoch(fields.time)
  if (!paidAt || paidAt > now)
    throw new PaymentFieldError(
      'time',
      'Periksa waktu transaksi WIB. Waktu tidak boleh di masa depan.',
    )
  if (source && paidAt < source.paidAt)
    throw new PaymentFieldError('time', 'Waktu tidak boleh mendahului transaksi asal.')

  const reason = fields.reason.trim()
  if (source && (!reason || reason.length > 500))
    throw new PaymentFieldError('reason', 'Tuliskan alasan dalam 1–500 karakter.')
  if (!fields.verified)
    throw new PaymentFieldError(
      'verified',
      'Cocokkan transaksi dengan mutasi merchant lalu centang verifikasi.',
    )

  const input: PaymentInput = {
    version: order.version,
    type,
    amountIdr: delta,
    paidAt,
    merchantVerified: true,
    ...(merchantReference && { merchantReference }),
    ...(source && { relatedPaymentId: source.id, reason }),
  }
  const target =
    source && source.availableIdr !== null
      ? { ...source, refundableIdr: source.availableIdr }
      : null
  checkPayment(input, order, target, now)
  return input
}
