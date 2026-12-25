import type { OrderDetail, PaymentEntry } from '../../../contracts/order-view'
import type { PaymentType } from '../../../modules/payments/domain/ledger'
import { element, money } from '../../shared/display'
import { wibInput } from '../wib-time'
import { names, signed } from './display'
import { PaymentFieldError, previewPayment } from './form-values'

export function configureForm(
  order: OrderDetail,
  type: PaymentType,
  source: PaymentEntry | null,
  now: number,
) {
  const amount = element<HTMLInputElement>('pay-amount')
  const reference = element<HTMLInputElement>('pay-reference')
  const time = element<HTMLInputElement>('pay-time')
  const reason = element<HTMLTextAreaElement>('pay-reason')
  const verified = element<HTMLInputElement>('pay-verified')
  const save = element<HTMLButtonElement>('pay-save')
  const additional = type === 'settlement' && order.balanceIdr !== null && order.balanceIdr <= 0
  const label = additional ? 'Penerimaan tambahan' : type === 'adjustment' ? 'Koreksi' : names[type]
  save.textContent = 'Simpan ' + label.toLowerCase()
  element('pay-action').textContent = type === 'adjustment' ? 'Koreksi kas' : label
  element('pay-total').textContent = money(order.finalAmountIdr)
  element('pay-paid').textContent = money(order.netPaidIdr)
  if (order.balanceIdr === null) element('pay-paid-label').textContent = 'Dana tercatat'
  time.value = wibInput(now)
  reason.required = !!source
  reference.required = !source

  const hint = element('pay-amount-hint')
  if (source) {
    const correcting = type === 'adjustment'
    const refund = source.type === 'refund'
    element('pay-source').hidden = false
    element('pay-original').textContent =
      source.merchantReference ??
      (source.relatedReference ? 'Terkait ' + source.relatedReference : 'Tanpa referensi')
    element('pay-original-time').textContent =
      new Date(source.paidAt * 1000).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }) + ' WIB'
    element('pay-record-label').textContent = names[source.type] + ' tercatat'
    element('pay-recorded').textContent = money(Math.abs(source.correctedIdr))
    element('pay-available').textContent =
      source.availableIdr === null ? '—' : money(source.availableIdr)
    element('pay-reason-label').hidden = false
    element('pay-reference-label').textContent = 'Referensi baru (opsional)'
    element('pay-time-label').textContent = correcting
      ? 'Waktu koreksi (WIB)'
      : 'Waktu pengembalian (WIB)'
    element('pay-heading').textContent = correcting
      ? 'Tinjau catatan QRIS'
      : 'Pengembalian dana QRIS'
    element('pay-guidance').textContent = correcting
      ? 'Riwayat awal tetap tersimpan'
      : 'Pastikan dana sudah dikembalikan'
    element('pay-instructions').textContent = correcting
      ? 'Koreksi dicatat sebagai transaksi terpisah. Untuk menyimpan, Anda harus masuk dalam 10 menit terakhir.'
      : 'Cocokkan nominal dan waktu pengembalian dengan mutasi merchant.'
    time.min = wibInput(source.paidAt)
    if (correcting) {
      element('pay-amount-label').textContent = 'Nominal sebenarnya (Rp)'
      hint.textContent =
        'Isi jumlah ' +
        (refund ? 'pengembalian' : 'penerimaan') +
        ' yang benar tanpa tanda minus. Isi 0 jika tidak ada transaksi.'
      amount.value = String(Math.abs(source.correctedIdr))
    } else {
      element('pay-amount-label').textContent = 'Dana yang dikembalikan (Rp)'
      hint.textContent = 'Isi dana yang benar-benar sudah dikembalikan kepada pelanggan.'
      element('pay-verification').textContent =
        'Dana sudah dikembalikan dan saya sudah mencocokkan transaksi ini.'
    }
  } else if (additional) {
    element('pay-guidance').textContent = 'Pesanan ini sudah lunas'
    element('pay-instructions').textContent =
      'Hanya catat transfer lain yang benar-benar masuk dengan referensi baru. Periksa riwayat untuk menghindari pencatatan ganda.'
    element('pay-amount-label').textContent = 'Penerimaan tambahan (Rp)'
    hint.textContent = 'Isi nominal transaksi baru. Periksa kelebihan dana sebelum menyimpan.'
  } else {
    const deposit = type === 'deposit'
    const due = deposit ? (order.depositDueIdr ?? 0) - order.netPaidIdr : (order.balanceIdr ?? 0)
    const description = deposit ? 'Sisa uang muka' : 'Sisa tagihan'
    if (due > 0) amount.value = String(due)
    const percent =
      deposit && order.purpose === 'acara' ? ' acara · ' + order.policies.depositPercent + '%' : ''
    element('pay-amount-label').textContent = (deposit ? 'DP' + percent : 'Pelunasan') + ' (Rp)'
    hint.textContent =
      (due > 0 ? description + ' ' + money(due) + '. ' : '') + 'Isi sesuai dana yang diterima.'
  }
  return { amount, reference, time, reason, verified }
}

export function renderPreview(
  order: OrderDetail,
  type: PaymentType,
  source: PaymentEntry | null,
  amount: string,
) {
  const delta = element('pay-delta')
  const balance = element('pay-balance')
  const description = element('pay-balance-label')
  const warning = element('pay-warning')
  description.textContent = order.balanceIdr === null ? 'Dana tersisa' : 'Sisa tagihan'
  delta.textContent = balance.textContent = '—'
  balance.classList.remove('settled')
  warning.hidden = true
  if (!amount.trim()) return
  try {
    const next = previewPayment(order, type, source, amount)
    const sign = type === 'adjustment' && next.delta > 0 ? '+' : ''
    delta.textContent = sign + signed(next.delta)
    balance.textContent = money(Math.abs(next.balanceIdr ?? next.netPaidIdr))
    balance.classList.toggle('settled', next.balanceIdr === 0)
    if (next.balanceIdr === null) {
      warning.textContent = 'Pesanan ditutup. Tidak ada tagihan aktif.'
    } else if (next.balanceIdr < 0) {
      description.textContent = 'Kelebihan dana'
      warning.textContent =
        'Dana melebihi total pesanan. Periksa kembali jumlah dan riwayat sebelum menyimpan.'
    } else if (type === 'settlement' && next.balanceIdr > 0) {
      warning.textContent = 'Masih ada sisa tagihan setelah pembayaran ini.'
    } else return
    warning.hidden = false
  } catch (cause) {
    if (!(cause instanceof PaymentFieldError)) throw cause
    warning.textContent = cause.message
    warning.hidden = false
  }
}
