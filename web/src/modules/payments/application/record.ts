import { MutationError } from '../../../shared/errors'
import { checkPayment } from '../domain/ledger'
import type { PaymentEntry, PaymentLedger, PaymentOperation } from './ports'

export async function recordPayment(
  ledger: PaymentLedger,
  operation: PaymentOperation,
  now: number,
) {
  const { key, orderId, input, actorId } = operation
  const { type, amountIdr } = input
  const version = input.version + 1
  function result(id: string, created: boolean) {
    return { created, payment: { id, orderId, version, type, amountIdr } }
  }
  function replay(entry: PaymentEntry) {
    if (
      entry.orderId !== orderId ||
      entry.actorId !== actorId ||
      entry.version !== version ||
      entry.type !== type ||
      entry.amountIdr !== amountIdr ||
      entry.paidAt !== input.paidAt ||
      entry.merchantReference !== (input.merchantReference ?? null) ||
      entry.relatedPaymentId !== (input.relatedPaymentId ?? null) ||
      entry.reason !== (input.reason ?? null)
    ) {
      throw new MutationError(409, 'Kunci pengiriman telah digunakan untuk transaksi lain.')
    }
    return result(entry.id, false)
  }
  const existing = await ledger.findOperation(key)
  if (existing) return replay(existing)

  const order = await ledger.order(orderId)
  if (!order) throw new MutationError(404, 'Pesanan tidak ditemukan.')
  try {
    if (order.version !== input.version)
      throw new MutationError(409, 'Pesanan sudah berubah. Muat ulang riwayat pembayaran.')
    const target = input.relatedPaymentId
      ? await ledger.target(orderId, input.relatedPaymentId)
      : null
    checkPayment(input, order, target, now)
    return result(await ledger.append(operation), true)
  } catch (error) {
    // Tab lain bisa menyelesaikan operasi yang sama antara pembacaan dan batch.
    const previous = await ledger.findOperation(key)
    if (previous) return replay(previous)
    throw error
  }
}
