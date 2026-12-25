// Semua rentang menggunakan waktu lokal WIB dengan batas akhir eksklusif.
const offset = 7 * 3600
const day = 86400

export function isReportPeriod(period: string) {
  if (!/^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/.test(period)) return false
  if (Number(period.slice(0, 4)) < 1970) return false
  if (period.length !== 10) return true
  // Date menormalisasi tanggal seperti 31 April. Tolak bila harinya berpindah.
  const parsed = Date.parse(period + 'T00:00:00Z')
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === period
}

export function reportRange(period: string) {
  if (!isReportPeriod(period)) throw new RangeError('Periode WIB tidak valid')
  const year = Number(period.slice(0, 4))
  const month = Number(period.slice(5, 7) || 1) - 1
  const date = Number(period.slice(8) || 1)
  const start = Date.UTC(year, month, date) / 1000 - offset
  const end =
    period.length === 10
      ? start + day
      : Date.UTC(year, month + (period.length === 4 ? 12 : 1), 1) / 1000 - offset
  return { start, end }
}

// Lengkapi juga jam, hari atau bulan tanpa transaksi agar skala grafik konsisten.
export function reportKeys(period: string) {
  const { start, end } = reportRange(period)
  const hourly = period.length === 10
  const count = hourly ? 24 : period.length === 4 ? 12 : (end - start) / day
  return Array.from({ length: count }, (_, index) =>
    hourly ? String(index).padStart(2, '0') : period + '-' + String(index + 1).padStart(2, '0'),
  )
}
