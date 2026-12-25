export function money(value: number | null) {
  return value === null ? 'Harga belum tersedia' : 'Rp' + value.toLocaleString('id-ID')
}

export function todayWib() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

export function element<T extends HTMLElement | HTMLSelectElement = HTMLElement>(id: string) {
  const node = document.getElementById(id)
  if (!node) throw new Error('Elemen tidak ditemukan ' + id)
  return node as T
}

export function textNode(tag: string, value: string) {
  const node = document.createElement(tag)
  node.textContent = value
  return node
}
