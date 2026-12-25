export interface QueueEntry {
  reference: string
  neededOn: string
  status: string
}
export interface OrderQueue {
  recent(reference?: string): Promise<QueueEntry[]>
  dashboard(day: { date: string; start: number; end: number }): Promise<{
    pending: number
    today: number
    cashIdr: number
    orders: QueueEntry[]
  }>
}
