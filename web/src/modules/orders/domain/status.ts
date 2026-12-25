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
