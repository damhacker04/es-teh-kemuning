import { MutationError } from '../../../shared/errors'
import {
  agreement,
  type Agreement,
  type Confirmation,
  type StoredItem,
} from '../domain/confirmation'
import {
  canTransition,
  closesWithoutDelivery,
  transitionWarnings,
  type OrderStatus,
} from '../domain/status'
import type { BusinessPolicies, OrderInput } from '../domain/types'

export interface Header {
  id: string
  reference: string
  version: number
  status: OrderStatus
}

export interface OrderDetail
  extends
    Header,
    Pick<
      OrderInput,
      'purpose' | 'delivery' | 'neededOn' | 'notes' | 'policyVersion' | 'catalogVersion'
    > {
  source: 'admin' | 'web'
  manualChannel: NonNullable<OrderInput['manualChannel']> | null
  neededTime: string | null
  requestedNeededTime: string | null
  requestedNeededOn: string
  policies: BusinessPolicies
  shippingIdr: number | null
  adjustmentIdr: number
  adjustmentReason: string | null
  finalAmountIdr: number | null
  depositDueIdr: number | null
  depositBasis: Confirmation['depositBasis'] | null
  createdAt: number
  completedAt: number | null
  netPaidIdr: number
  balanceIdr: number | null
  paymentStatus: string
  items: StoredItem[]
  history: {
    version: number
    status: OrderStatus
    reason: string | null
    createdAt: number
    actor: string | null
  }[]
}

export interface Transition {
  version: number
  status: Exclude<OrderStatus, 'requested' | 'confirmed'>
  reason?: string
}

export interface OrderManagement {
  detail(id: string): Promise<OrderDetail | null>
  confirm(current: Header, terms: Agreement, actorId: string): Promise<Header>
  transition(
    current: Header,
    status: Transition['status'],
    reason: string | null,
    actorId: string,
  ): Promise<Header>
}

export async function requireOrder(store: OrderManagement, id: string, version?: number) {
  const order = await store.detail(id)
  if (!order) throw new MutationError(404, 'Pesanan tidak ditemukan.')
  if (version !== undefined && order.version !== version)
    throw new MutationError(409, 'Pesanan telah berubah. Muat ulang sebelum melanjutkan.')
  return order
}

export async function confirmOrder(
  store: OrderManagement,
  id: string,
  actorId: string,
  input: Confirmation,
  todayWib: string,
) {
  const current = await requireOrder(store, id, input.version)
  if (!canTransition(current.status, 'confirmed'))
    throw new MutationError(409, 'Hanya permintaan baru yang bisa dikonfirmasi.')
  const terms = agreement(current, input, todayWib)
  const result = await store.confirm(current, terms, actorId)
  return {
    ...result,
    finalAmountIdr: terms.finalAmountIdr,
    depositDueIdr: terms.depositDueIdr,
    warnings: terms.warnings,
  }
}

export async function transitionOrder(
  store: OrderManagement,
  id: string,
  actorId: string,
  input: Transition,
) {
  const current = await requireOrder(store, id, input.version)
  if (!canTransition(current.status, input.status))
    throw new MutationError(409, 'Perubahan status tidak diizinkan dari tahap ini.')
  const reason = input.reason?.trim() || null
  if (closesWithoutDelivery(input.status) && !reason)
    throw new MutationError(422, 'Tuliskan alasan penutupan pesanan.')
  const result = await store.transition(current, input.status, reason, actorId)
  return { ...result, warnings: transitionWarnings(current, input.status) }
}
