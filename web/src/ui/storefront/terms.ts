import { catalog } from './catalog'
import { element, textNode } from '../shared/display'

const lead = (days: number) => (days ? 'H-' + days : 'pada hari pengambilan atau pengantaran')

async function refresh() {
  const store = await catalog()
  const p = store.policies
  element('answer-0-1').textContent =
    'Pesanan biasa untuk diambil sendiri tidak terkena minimum acara. Pesanan acara atau antar perlu setidaknya ' +
    p.minimumMedium +
    ' cup Medium dengan ukuran pasti.'
  element('answer-0-2').textContent =
    'Subtotal hanya memuat harga yang tersedia. Konfirmasikan ukuran dan harga yang belum pasti, tambahan, ongkir dan harga khusus mulai ' +
    (p.specialPriceAboveMedium + 1) +
    ' Medium.'
  element('answer-1-0').textContent =
    'Stand buka setiap hari pukul ' +
    store.opensAt +
    '–' +
    store.closesAt +
    ' WIB. Batas pemesanan pukul ' +
    store.orderCutoff +
    ' WIB. Pesan 50 cup paling lambat ' +
    lead(p.leadDaysFor50) +
    ' dan mulai 201 cup paling lambat ' +
    lead(p.leadDaysOver200) +
    '.'
  if (p.leadDays51To200 !== null) {
    const answer = element('answer-1-1')
    answer.textContent = 'Untuk 51–200 cup, pesan paling lambat ' + lead(p.leadDays51To200) + '.'
    answer.parentElement?.querySelector('strong')?.remove()
  }
  element('answer-2-0').textContent =
    'Minimal ' +
    p.minimumMedium +
    ' Medium. Tanyakan cakupan pengantaran dan ongkir melalui WhatsApp.'
  if (store.location)
    element('answer-2-1').textContent =
      store.location + '. Sepakati waktu pengambilan bersama Om Agus.'
  element('answer-3-0').textContent =
    'Gunakan QRIS setelah menerima petunjuk Om Agus. Untuk acara, uang muka ' +
    p.depositPercent +
    '% dan pelunasan paling lambat ' +
    lead(p.settlementDaysBefore) +
    '.'
  const panel = element('additional-faq')
  for (const item of store.faq) {
    const details = document.createElement('details')
    details.append(textNode('summary', item.question))
    if (item.pending) details.append(textNode('strong', 'Menunggu konfirmasi'))
    details.append(textNode('p', item.answer))
    panel.append(details)
  }
  panel.hidden = !store.faq.length
}

void refresh().catch(() => {
  /* Informasi umum tetap tersedia tanpa katalog. */
})
