import type { OrderDetail, Transition } from '../../../contracts/order-view'
import { closesWithoutDelivery } from '../../../modules/orders/domain/status'
import { money } from '../../shared/display'
import { dateLabel, ready } from './presentation'

export function actions(order: OrderDetail): Record<Transition['status'], string> {
  return {
    preparing: 'Mulai siapkan',
    ready: 'Tandai ' + ready(order.delivery).toLowerCase(),
    completed: 'Selesaikan pesanan',
    rejected: 'Tolak permintaan',
    expired: 'Tandai kedaluwarsa',
    cancelled: 'Batalkan pesanan',
  }
}
export function progress(order: OrderDetail, status: Transition['status']) {
  const count = order.items.reduce((sum, item) => sum + item.qty, 0)
  const prompts = {
    preparing: 'Siapkan ' + count + ' cup sesuai ukuran dan catatan pelanggan.',
    ready: 'Pastikan jumlah dan ukuran ' + count + ' cup sudah sesuai sebelum diserahkan.',
    completed:
      'Pastikan ' +
      count +
      ' cup sudah diterima pelanggan. Pesanan selesai akan masuk laporan penjualan.',
    cancelled: 'Pastikan pembatalan sudah disepakati dengan pelanggan.',
    expired: 'Pastikan batas waktu konfirmasi pelanggan sudah terlewati.',
    rejected: 'Pastikan pelanggan sudah diberi tahu bahwa pesanannya tidak bisa diterima.',
  }
  return prompts[status]
}
export function paymentNotice(order: OrderDetail): [string, string] {
  const { status, netPaidIdr, depositDueIdr, balanceIdr } = order
  if (status === 'requested')
    return [
      'Sebelum menerima',
      'Cocokkan kode dengan chat atau catatan pelanggan. Pastikan harga dan jadwal sudah disepakati.',
    ]
  if (closesWithoutDelivery(status))
    return [
      'Pesanan ditutup',
      netPaidIdr > 0
        ? 'Dana masih tercatat. Periksa pengembalian secara terpisah.'
        : 'Tidak ada tagihan aktif.',
    ]
  if (order.paymentStatus === 'review')
    return ['Periksa pembayaran', 'Saldo perlu ditinjau. Cocokkan dengan transaksi merchant.']
  if (balanceIdr === 0)
    return [
      'Pembayaran lunas',
      status === 'completed'
        ? 'Pesanan selesai dan masuk laporan penjualan.'
        : progress(
            order,
            status === 'confirmed' ? 'preparing' : status === 'preparing' ? 'ready' : 'completed',
          ),
    ]
  const waiting = netPaidIdr < (depositDueIdr ?? 0)
  const title = waiting
    ? 'Menunggu DP'
    : netPaidIdr > 0
      ? 'Pembayaran sebagian'
      : 'Menunggu pembayaran'
  const deadline = new Date(order.neededOn + 'T00:00:00Z')
  deadline.setUTCDate(deadline.getUTCDate() - order.policies.settlementDaysBefore)
  const repayment =
    order.purpose === 'acara'
      ? 'Pelunasan paling lambat ' + dateLabel(deadline.toISOString().slice(0, 10)) + '.'
      : 'Periksa penerimaan dana sebelum menyerahkan pesanan.'
  return [
    title,
    (waiting ? 'Kekurangan DP ' + money((depositDueIdr ?? 0) - netPaidIdr) + '. ' : '') + repayment,
  ]
}
