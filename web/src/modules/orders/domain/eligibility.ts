import { defaultPolicies, OrderError, type OrderInput, type Quote } from './types'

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
  input: Pick<OrderInput, 'neededOn' | 'purpose' | 'delivery'>,
  counts: Pick<Quote, 'totalCups' | 'mediumCups'>,
  todayWib: string,
  policies = defaultPolicies,
): string[] {
  const days = calendarDay(input.neededOn) - calendarDay(todayWib)
  if (days < 0) throw new OrderError('Tanggal kebutuhan tidak boleh di masa lalu.')

  const { totalCups, mediumCups } = counts
  if (
    (input.purpose === 'acara' || input.delivery === 'antar') &&
    mediumCups < policies.minimumMedium
  ) {
    throw new OrderError(
      `Pesanan acara atau antar memerlukan minimal ${policies.minimumMedium} cup Medium.`,
    )
  }

  const warnings: string[] = []
  const lead =
    totalCups === 50
      ? policies.leadDaysFor50
      : totalCups > 200
        ? policies.leadDaysOver200
        : totalCups > 50
          ? policies.leadDays51To200
          : 0
  if (lead === null) {
    warnings.push('Jadwal persiapan untuk 51–200 cup perlu dikonfirmasi.')
  } else if (days < lead) {
    warnings.push(
      `Pesan ${totalCups} cup paling lambat H-${lead}. Konfirmasikan jadwal dengan Om Agus.`,
    )
  }
  if (mediumCups > policies.specialPriceAboveMedium) {
    warnings.push(
      `Harga khusus di atas ${policies.specialPriceAboveMedium} cup Medium dikonfirmasi terpisah. Subtotal memakai harga standar.`,
    )
  }
  if (input.purpose === 'acara') {
    const deadline =
      policies.settlementDaysBefore === 0 ? 'pada hari acara' : 'H-' + policies.settlementDaysBefore
    warnings.push(
      `Untuk acara, DP ${policies.depositPercent}% setelah konfirmasi dan pelunasan paling lambat ${deadline}.`,
    )
  }
  if (input.delivery === 'antar') {
    warnings.push('Konfirmasikan tujuan dan ongkir melalui WhatsApp.')
  }
  return warnings
}
