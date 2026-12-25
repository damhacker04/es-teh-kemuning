import type { OrderInput, Quote } from '../../modules/orders/domain/types'
import { element, money, textNode } from '../shared/display'
import { sizeName, whatsappURL } from './catalog'
import { cup } from './order-drink'
import { settleOrderMotion } from './order-motion'

export interface Receipt {
  reference: string
  summary?: Pick<Quote, 'totalCups' | 'subtotalIdr'>
}

function dateLabel(day: string, before = 0) {
  const calendar = new Date(day + 'T00:00:00Z')
  calendar.setUTCDate(calendar.getUTCDate() - before)
  return calendar.toLocaleDateString('id-ID', { dateStyle: 'long', timeZone: 'UTC' })
}

function deliveryDetails(order: OrderInput) {
  return [
    order.purpose === 'acara' ? 'Acara' : 'Pesanan biasa',
    order.delivery === 'antar' ? 'Diantar' : 'Ambil sendiri',
    dateLabel(order.neededOn),
  ]
}

export function screen(id: 'entry' | 'review' | 'success') {
  settleOrderMotion()
  const main = element('main')
  main.dataset.screen = id
  for (const name of ['entry', 'review', 'success']) element(name).hidden = name !== id
  const steps = element('step').children
  const active = { entry: 0, review: 1, success: 2 }[id]
  Array.from(steps).forEach((step, i) => {
    if (i === active) step.setAttribute('aria-current', 'step')
    else step.removeAttribute('aria-current')
  })
  element('order-heading').hidden = id === 'success'
  const title = element(id === 'success' ? 'saved-title' : 'title')
  if (id !== 'success') {
    title.textContent = id === 'entry' ? 'Susun pesananmu.' : 'Periksa pesananmu.'
    element('subtitle').textContent =
      id === 'entry'
        ? 'Pilih minuman, tentukan jumlah dan atur waktu pengambilan atau pengantaran.'
        : 'Pastikan minuman dan tanggalnya sudah benar.'
  }
  title.focus({ preventScroll: true })
  main.scrollIntoView({ block: 'start', behavior: 'instant' })
}

export function recoveryView(order?: OrderInput) {
  for (const id of ['review-items', 'review-details', 'edit', 'review-quote'])
    element(id).hidden = !!order
  element('recovery-fields').hidden = element('recovery-check').hidden = !order
  if (!order) return
  const cups = order.items.reduce((count, item) => count + item.qty, 0)
  element('recovery-details').textContent = [cups + ' cup', ...deliveryDetails(order)].join(' · ')
  screen('review')
  element('title').textContent = 'Pulihkan kode pesanan.'
  element('subtitle').textContent = 'Cocokkan kembali rincian yang dikirim sebelumnya.'
}

export function review(order: OrderInput, quote: Quote, settlementDays: number) {
  recoveryView()
  const items = quote.items.map((item) => {
    const row = document.createElement('div')
    row.className = 'review-item'
    const info = document.createElement('div')
    const price =
      item.unitPriceIdr === null ? ' · Harga belum tersedia' : ' × ' + money(item.unitPriceIdr)
    info.append(
      textNode('h3', item.productName),
      textNode('p', sizeName(item)),
      textNode('strong', item.qty + ' cup' + price),
    )
    row.append(cup(item.slug, item.productName, item.photoId), info)
    return row
  })
  element('review-items').replaceChildren(...items)
  const fields = ['Keperluan', 'Penerimaan', 'Tanggal', 'Catatan']
  const details = [...deliveryDetails(order), order.notes.trim() || '—'].map((value, i) => {
    const field = document.createElement('div')
    field.className = 'order-pair'
    field.append(textNode('dt', fields[i] ?? ''), textNode('dd', value))
    return field
  })
  element('review-details').replaceChildren(...details)
  element('review-cups').textContent = 'Subtotal · ' + quote.totalCups + ' cup'
  element('review-total').textContent = money(quote.subtotalIdr)
  const warnings = quote.warnings.map((note) => textNode('p', note))
  if (order.purpose === 'acara') {
    warnings.push(
      textNode('strong', 'Batas pelunasan acara · ' + dateLabel(order.neededOn, settlementDays)),
    )
  }
  element('review-guidance').replaceChildren(...warnings)
  screen('review')
}

async function copy(text: string, codeOnly: boolean) {
  const notice = element('copied')
  const fallback = element<HTMLTextAreaElement>('manual-summary')
  element('manual-label').hidden = true
  try {
    await navigator.clipboard.writeText(text)
    notice.textContent = codeOnly ? 'Kode disalin.' : 'Ringkasan disalin tanpa catatan pribadi.'
    if (codeOnly) element('copy').textContent = 'Kode sudah disalin'
  } catch {
    element('manual-label').hidden = false
    fallback.value = text
    fallback.rows = codeOnly ? 1 : 6
    fallback.focus()
    fallback.select()
    notice.textContent = 'Pilih dan salin teks berikut secara manual.'
  }
}

export function success(
  receipt: Receipt,
  order: OrderInput,
  quote: Quote | null,
  phone: string | null,
) {
  const { reference, summary = quote } = receipt
  // Jangan memakai harga atau nama varian terbaru untuk bukti revisi lama.
  const total = summary
    ? summary.totalCups + ' cup · Subtotal ' + money(summary.subtotalIdr)
    : 'Rincian dikonfirmasi dengan toko'
  element('reference').textContent = reference
  element('saved-total').textContent = total + ' · ' + dateLabel(order.neededOn)
  const intro = 'Halo Om Agus, mohon konfirmasi permintaan ' + reference + '.'
  // Hanya kode diteruskan ke WhatsApp. Ringkasan tambahan disalin atas permintaan.
  const href = whatsappURL(phone, intro)
  if (href) {
    const link = element<HTMLAnchorElement>('whatsapp')
    link.href = href
    link.hidden = false
    element('contact').textContent =
      'Kirim kode ini lewat WhatsApp agar Om Agus bisa memastikan harga dan jadwal pesananmu.'
  }
  const message = [
    intro,
    ...(quote?.items ?? []).map(
      (item) => item.qty + ' × ' + item.productName + ' · ' + sizeName(item),
    ),
    deliveryDetails(order).join(' · '),
    total,
    'Mohon info ketersediaan, total akhir dan cara pembayaran. Terima kasih.',
  ].join('\n')
  element('copy').onclick = () => void copy(reference, true)
  element('copy-order').onclick = () => void copy(message, false)
  document.querySelector('.site-header .to-order')?.setAttribute('href', '/pesan')
  screen('success')
}
