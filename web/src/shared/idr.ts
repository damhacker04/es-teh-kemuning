export function money(value: number | null) {
  return value === null ? 'Harga belum tersedia' : 'Rp' + value.toLocaleString('id-ID')
}
