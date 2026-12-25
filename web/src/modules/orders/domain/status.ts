const transitions = {
  requested: ['confirmed', 'rejected', 'expired', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  rejected: [],
  cancelled: [],
  expired: [],
} as const

export type OrderStatus = keyof typeof transitions

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  const next: readonly OrderStatus[] = transitions[from]
  return next.includes(to)
}

export function closesWithoutDelivery(status: OrderStatus) {
  return status === 'cancelled' || status === 'rejected' || status === 'expired'
}

interface PaymentSummary {
  netPaidIdr: number
  depositDueIdr: number | null
  balanceIdr: number | null
}

export function transitionWarnings(current: PaymentSummary, next: OrderStatus) {
  if (next === 'cancelled' && current.netPaidIdr > 0)
    return ['Dana tetap tercatat. Periksa kebutuhan pengembalian secara terpisah.']
  if (['preparing', 'ready', 'completed'].includes(next) && (current.balanceIdr ?? 0) > 0)
    return [
      current.netPaidIdr < (current.depositDueIdr ?? 0)
        ? 'Uang muka belum terpenuhi.'
        : 'Masih ada sisa tagihan.',
    ]
  return []
}
