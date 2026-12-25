import type { OrderStatus } from '../domain/status'
import type { OrderInput } from '../domain/types'

export interface QueueEntry {
  id: string
  version: number
  totalCups: number
  finalAmountIdr: number | null
  reference: string
  neededOn: string
  neededTime: string | null
  status: OrderStatus
  delivery: OrderInput['delivery']
  purpose: OrderInput['purpose']
  source: 'admin' | 'web'
  createdAt: number
  estimatedIdr: number | null
}
export interface OrderFilter {
  page: number
  limit: number
  reference?: string
  status?: string
  date?: string
  from?: string
  to?: string
}
export interface OrderQueue {
  list(
    filter: OrderFilter,
  ): Promise<{ orders: QueueEntry[]; page: number; limit: number; total: number }>
  recent(reference?: string): Promise<QueueEntry[]>
  dashboard(day: { date: string; start: number; end: number }): Promise<{
    pending: number
    today: number
    completedToday: number
    date: string
    schedule: QueueEntry[]
    cashIdr: number
    settlementDue: number
    depositPending: number
    orders: QueueEntry[]
  }>
}
