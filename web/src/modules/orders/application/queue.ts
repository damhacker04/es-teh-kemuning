export interface QueueEntry {
  id: string
  version: number
  totalCups: number
  finalAmountIdr: number | null
  reference: string
  neededOn: string
  status: string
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
    cashIdr: number
    settlementDue: number
    depositPending: number
    orders: QueueEntry[]
  }>
}
