import { catalog, clockWib, type Storefront } from './catalog'
import { element, textNode } from '../shared/display'

const lead = (days: number) => (days ? 'H-' + days : 'pada hari kebutuhan')

function policyAnswers(store: Storefront) {
  const p = store.policies
  const pendingCount = store.variants.filter((v) => v.size === 'pending').length
  const pending =
    pendingCount > 0
      ? ` Ukuran dan harga ${pendingCount} rasa masih perlu dikonfirmasi. Jumlahnya masuk hitungan cup, tetapi belum masuk subtotal atau hitungan Medium.`
      : ''
  return {
    minimum: `Pesanan acara atau antar memerlukan minimal ${p.minimumMedium} cup Medium. Minimum ini juga berlaku untuk pesanan acara yang diambil sendiri. Pesanan biasa yang diambil sendiri boleh kurang dari itu.`,
    price: `Subtotal memakai harga standar minuman yang sudah tersedia.${pending} Sepakati tambahan gula atau es, ongkir dan harga khusus untuk lebih dari ${p.specialPriceAboveMedium} cup Medium lewat WhatsApp.`,
    schedule: `Stand buka setiap hari pukul ${clockWib(store.opensAt)}–${clockWib(store.closesAt)} WIB. Batas pemesanan pukul ${clockWib(store.orderCutoff)} WIB. Untuk tepat 50 cup, pesan paling lambat ${lead(p.leadDaysFor50)}. Untuk lebih dari 200 cup, pesan paling lambat ${lead(p.leadDaysOver200)}. Jadwal mengikuti jumlah seluruh cup dan tetap perlu dikonfirmasi.`,
    preparation:
      p.leadDays51To200 === null
        ? null
        : `Untuk 51–200 cup, pesan paling lambat ${lead(p.leadDays51To200)}. Sepakati jadwal akhir bersama Om Agus.`,
    delivery: `Pengantaran memerlukan minimal ${p.minimumMedium} cup Medium. Tanyakan apakah tujuanmu termasuk area gratis ongkir. Konfirmasikan alamat lengkap dan ongkir lewat WhatsApp karena ongkir belum masuk subtotal.`,
    pickup: store.location
      ? `Lokasi pengambilan di ${store.location}. Sepakati waktu pengambilan bersama Om Agus.`
      : null,
    payment: `Gunakan QRIS setelah Om Agus mengonfirmasi total dan petunjuk pembayaran. Untuk acara, uang muka ${p.depositPercent}% dan pelunasan paling lambat ${lead(p.settlementDaysBefore)}. Om Agus akan memeriksa pembayaranmu.`,
  }
}

export type PolicyField = keyof ReturnType<typeof policyAnswers>

function showPolicies(store: Storefront) {
  element('terms-cutoff').textContent = 'Pukul ' + clockWib(store.orderCutoff) + ' WIB'
  for (const [field, answer] of Object.entries(policyAnswers(store))) {
    if (!answer) continue
    const node = document.querySelector(`[data-policy="${field}"]`)
    if (!node) continue
    node.textContent = answer
    if (field === 'preparation' || field === 'pickup')
      node.closest('details')?.querySelector('.pending-badge')?.remove()
  }
}

function showFaq(items: Storefront['faq']) {
  if (!items.length) return
  const panel = element('additional-faq')
  for (const item of items) {
    const details = document.createElement('details')
    details.open = true
    details.append(textNode('summary', item.question))
    if (item.pending) {
      const badge = textNode('span', 'Menunggu konfirmasi')
      badge.className = 'pending-badge'
      details.append(badge)
    }
    details.append(textNode('p', item.answer))
    panel.append(details)
  }
  panel.hidden = false
  element('additional-link').hidden = false
}

const retry = element<HTMLButtonElement>('retry-terms')
const fallback = element('terms-fallback')

async function refresh() {
  retry.disabled = true
  try {
    const store = await catalog()
    showPolicies(store)
    showFaq(store.faq)
    if (!fallback.hidden) element('terms-stats').focus()
    else if (store.faq.length && location.hash === '#additional-faq')
      element('additional-faq').scrollIntoView()
    fallback.hidden = true
  } catch {
    fallback.hidden = false
  } finally {
    retry.disabled = false
  }
}

retry.addEventListener('click', refresh)
void refresh()
