import type { OrderStatus } from '../../../modules/orders/domain/status'

export const labels: Record<OrderStatus, string> = {
  requested: 'Permintaan',
  confirmed: 'Dikonfirmasi',
  preparing: 'Diproses',
  ready: 'Siap',
  completed: 'Selesai',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
  expired: 'Kedaluwarsa',
}
