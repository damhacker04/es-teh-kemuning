// Penanda per tab hanya menyimpan UUID acak. Server mencocokkan isi permintaan asli.
// Jangan pulihkan harga, catatan, kode hasil atau token dari sesi browser.
const marker = 'dapoer.pending.v1'

export function pendingKey() {
  try {
    const key = sessionStorage.getItem(marker)
    if (key && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))
      return key
  } catch {
    // Mode privat tetap dapat mengulang pengiriman selama halaman terbuka.
  }
  return undefined
}

export function markPending(key?: string) {
  try {
    if (key) sessionStorage.setItem(marker, key)
    else sessionStorage.removeItem(marker)
  } catch {
    // Halaman masih memegang kunci di memori.
  }
}
