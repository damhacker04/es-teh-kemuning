import { OrderError, timeWib, type Item, type OrderInput } from './types'

export function mergeItems(items: readonly Item[]): Item[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new OrderError('Tambahkan minuman ke pesanan terlebih dahulu.')
  }
  const quantities = new Map<string, number>()
  for (const item of items) {
    if (typeof item?.variantId !== 'string' || !item.variantId.trim()) {
      throw new OrderError('Pilih varian minuman yang tersedia.')
    }
    const { variantId, qty } = item
    const previous = quantities.get(variantId) ?? 0
    if (!Number.isSafeInteger(qty) || qty < 1 || previous + qty > 9999) {
      throw new OrderError('Jumlah tiap varian harus bilangan bulat 1–9.999 cup.')
    }
    quantities.set(variantId, previous + qty)
  }
  // Urutan tetap tanpa bergantung pada bahasa perangkat atau urutan klik.
  return [...quantities]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([variantId, qty]) => ({ variantId, qty }))
}

// Gunakan hanya data bisnis dengan urutan properti tetap untuk sidik permintaan.
export function normalizeOrder(input: OrderInput): OrderInput {
  if (input.purpose !== 'biasa' && input.purpose !== 'acara') {
    throw new OrderError('Pilih keperluan pesanan.')
  }
  if (input.delivery !== 'ambil' && input.delivery !== 'antar') {
    throw new OrderError('Pilih cara menerima pesanan.')
  }
  if (input.manualChannel !== undefined && !['whatsapp', 'stand'].includes(input.manualChannel))
    throw new OrderError('Pilih asal pesanan manual.')
  if (input.neededTime != null && !timeWib.test(input.neededTime))
    throw new OrderError('Periksa jam pesanan dalam WIB.')
  if (typeof input.notes !== 'string' || input.notes.length > 500) {
    throw new OrderError('Panjang catatan maksimal 500 karakter.')
  }
  for (const version of [input.catalogVersion, input.policyVersion]) {
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new OrderError('Muat ulang katalog dan ketentuan pesanan.')
    }
  }

  return {
    items: mergeItems(input.items),
    purpose: input.purpose,
    delivery: input.delivery,
    neededOn: input.neededOn,
    ...(input.manualChannel && { manualChannel: input.manualChannel }),
    ...(input.neededTime && { neededTime: input.neededTime }),
    notes: input.notes.replace(/\r\n?/g, '\n').trim(),
    catalogVersion: input.catalogVersion,
    policyVersion: input.policyVersion,
  }
}
