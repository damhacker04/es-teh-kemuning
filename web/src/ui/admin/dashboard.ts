import { element, money, textNode } from '../shared/display'
import { startProducts } from './products'
import { startMedia } from './media'
import { startPromotions } from './promotions'
import { startSession } from './session'
import { adminRequest, AdminError } from './api'
import { startOrders } from './orders/router'
import { home } from './orders/home'
import { startPayments } from './payments/router'

const section = element('main').dataset.section

interface Sales {
  monthWib: string
  completedOrders: number
  salesIdr: number
}

interface Cashflow {
  monthWib: string
  receivedIdr: number
  refundsIdr: number
  adjustmentsIdr: number
  netCashIdr: number
}

interface Outstanding {
  openOrders: number
  outstandingIdr: number
}

async function report(signal: AbortSignal) {
  const [cash, balances, sales] = await Promise.all([
    adminRequest<Cashflow>('/api/reports/cashflow', { signal }),
    adminRequest<Outstanding>('/api/reports/balances', { signal }),
    adminRequest<Sales>('/api/reports/sales', { signal }),
  ])
  if (sales.monthWib !== cash.monthWib) {
    throw new AdminError(409, 'Periode laporan berubah. Muat ulang untuk melihat bulan terbaru.')
  }
  const results = element('results')
  function line(label: string, value: string) {
    const row = document.createElement('div')
    row.replaceChildren(textNode('span', label), textNode('strong', value))
    results.appendChild(row)
  }
  results.appendChild(textNode('h3', 'Penjualan'))
  line('Pesanan selesai', String(sales.completedOrders))
  line('Nilai pesanan selesai', money(sales.salesIdr))
  results.appendChild(textNode('h3', 'Arus kas'))
  line('Penerimaan', money(cash.receivedIdr))
  line('Pengembalian dana', money(cash.refundsIdr))
  line('Koreksi', money(cash.adjustmentsIdr))
  line('Kas bersih', money(cash.netCashIdr))
  results.appendChild(textNode('h3', 'Tagihan aktif · semua periode'))
  line('Pesanan belum lunas', String(balances.openOrders))
  line('Sisa tagihan', money(balances.outstandingIdr))
  const month = new Date(cash.monthWib + '-01T00:00:00Z')
  return (
    month.toLocaleDateString('id-ID', {
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }) + ' · WIB'
  )
}

let request: AbortController | undefined
let refreshPayments: (() => void) | undefined

async function load(signal: AbortSignal) {
  const message = element('status')
  try {
    const result = await (section ? report(signal) : home(signal))
    if (signal.aborted) return
    message.textContent = result
    message.hidden = !result
  } catch (error) {
    if (!signal.aborted) {
      message.hidden = false
      message.textContent =
        error instanceof AdminError
          ? error.message
          : 'Data toko belum dapat dimuat. Periksa koneksi dan akses akun.'
    }
  }
}

startSession(
  (firstVisit) => {
    // Segarkan ringkasan setelah pemeriksaan sesi. Jangan timpa isian editor.
    if (!firstVisit && section) {
      refreshPayments?.()
      return
    }
    request?.abort()
    request = new AbortController()
    const { signal } = request
    if (section === 'produk') startProducts(signal)
    else if (section === 'media') startMedia(signal)
    else if (section === 'promo') startPromotions(signal)
    else if (section === 'pesanan') startOrders(signal)
    else if (section === 'pembayaran') refreshPayments = startPayments(signal)
    else if (document.getElementById('status')) void load(signal)
  },
  () => request?.abort(),
)
