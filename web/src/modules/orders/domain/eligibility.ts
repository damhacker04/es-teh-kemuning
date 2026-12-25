import { OrderError, type OrderInput, type Quote } from './types'

// Kedua nilai sudah berupa tanggal kalender WIB. UTC hanya untuk menghitung
// selisih hari tanpa pengaruh zona waktu mesin yang menjalankan kode.
function calendarDay(value: string): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new OrderError('Pilih tanggal dengan format YYYY-MM-DD.')
  }
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new OrderError('Tanggal kalender tidak valid.')
  }
  return date.getTime() / 86_400_000
}

export function checkEligibility(
  input: OrderInput,
  counts: Pick<Quote, 'totalCups' | 'mediumCups'>,
  todayWib: string,
): string[] {
  const days = calendarDay(input.neededOn) - calendarDay(todayWib)
  if (days < 0) throw new OrderError('Tanggal kebutuhan tidak boleh di masa lalu.')

  const { totalCups, mediumCups } = counts
  if ((input.purpose === 'acara' || input.delivery === 'antar') && mediumCups < 50) {
    throw new OrderError('Pesanan acara atau antar memerlukan minimal 50 cup Medium.')
  }

  const warnings: string[] = []
  if (totalCups === 50 && days < 1) {
    warnings.push('Pesan 50 cup paling lambat H-1. Konfirmasikan ketersediaan dengan Om Agus.')
  } else if (totalCups > 50 && totalCups <= 200) {
    warnings.push('Jadwal persiapan untuk 51–200 cup perlu dikonfirmasi.')
  } else if (totalCups > 200 && days < 7) {
    warnings.push(
      'Pesan lebih dari 200 cup paling lambat H-7. Konfirmasikan jadwal dengan Om Agus.',
    )
  }
  if (mediumCups > 200) {
    warnings.push(
      'Harga khusus di atas 200 cup Medium dikonfirmasi terpisah. Subtotal memakai harga standar.',
    )
  }
  if (input.purpose === 'acara') {
    warnings.push('Untuk acara, DP 50% setelah konfirmasi dan pelunasan paling lambat H-1.')
  }
  if (input.delivery === 'antar') {
    warnings.push('Konfirmasikan tujuan dan ongkir melalui WhatsApp.')
  }
  return warnings
}
