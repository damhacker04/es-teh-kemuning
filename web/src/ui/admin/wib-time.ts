// datetime-local memuat jam dinding tanpa zona. WIB selalu UTC+7.
export function wibInput(seconds: number) {
  const value = new Date((seconds + 7 * 3600) * 1000).toISOString().slice(0, 19)
  return value.endsWith(':00') ? value.slice(0, 16) : value
}

export function wibEpoch(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(value)) return null
  const seconds = Date.parse(value + '+07:00') / 1000
  if (!Number.isSafeInteger(seconds) || seconds < 0) return null
  // Tolak normalisasi otomatis seperti 31 Februari menjadi bulan Maret.
  const normalized = value.length === 19 && value.endsWith(':00') ? value.slice(0, 16) : value
  return wibInput(seconds) === normalized ? seconds : null
}
