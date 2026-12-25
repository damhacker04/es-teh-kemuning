import type { Item, OrderInput } from '../../modules/orders/domain/types'

const key = 'dapoer.cart.v1'
type Draft = Omit<OrderInput, 'notes'>

// Data per tab tidak tepercaya. Pilih kolom satu per satu, tanpa menyimpan
// harga, catatan pelanggan, kode permintaan atau token verifikasi.
function draft(source: Partial<Draft> | null): Draft | undefined {
  if (!source || !Array.isArray(source.items) || source.items.length > 100) return
  const { purpose, delivery, neededOn, catalogVersion, policyVersion } = source
  if (
    (purpose !== 'biasa' && purpose !== 'acara') ||
    (delivery !== 'ambil' && delivery !== 'antar') ||
    typeof neededOn !== 'string' ||
    (neededOn !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(neededOn)) ||
    !catalogVersion ||
    !Number.isSafeInteger(catalogVersion) ||
    catalogVersion < 1 ||
    !policyVersion ||
    !Number.isSafeInteger(policyVersion) ||
    policyVersion < 1
  )
    return

  const items: Item[] = []
  const ids = new Set<string>()
  for (const item of source.items) {
    const { variantId, qty } = item ?? {}
    if (
      typeof variantId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,96}$/.test(variantId) ||
      ids.has(variantId) ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > 9999
    )
      return
    items.push({ variantId, qty })
    ids.add(variantId)
  }
  return { items, purpose, delivery, neededOn, catalogVersion, policyVersion }
}

export function readCart(): Draft | undefined {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw && raw.length < 20000) return draft(JSON.parse(raw))
  } catch {
    // Sesi privat atau data rusak tidak boleh memblokir pemesanan.
  }
  return undefined
}
export function rememberCart(order: OrderInput) {
  const value = draft(order)
  if (!value) return
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Keranjang di memori masih berfungsi saat penyimpanan dibatasi.
  }
}
export function clearCart() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // Penyimpanan opsional. Tetap tampilkan kode hasil dari server.
  }
}
