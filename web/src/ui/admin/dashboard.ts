import { element } from '../shared/display'
import { startProducts } from './products'
import { startMedia } from './media'
import { startPromotions } from './promotions'
import { startSession } from './session'
import { AdminError } from './api'
import { startReports } from './reports/controller'
import { startOrders } from './orders/router'
import { home } from './orders/home'
import { startPayments } from './payments/router'
import { startContent } from './content'

const section = element('main').dataset.section

let request: AbortController | undefined
let refreshSection: (() => void) | undefined

async function load(signal: AbortSignal) {
  const message = element('status')
  try {
    const result = await home(signal)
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
      refreshSection?.()
      return
    }
    request?.abort()
    request = new AbortController()
    const { signal } = request
    if (section === 'produk') startProducts(signal)
    else if (section === 'media') startMedia(signal)
    else if (section === 'promo') startPromotions(signal)
    else if (section === 'pesanan') startOrders(signal)
    else if (section === 'pembayaran') refreshSection = startPayments(signal)
    else if (section === 'laporan') refreshSection = startReports(signal)
    else if (section === 'ketentuan' || section === 'pengaturan')
      startContent(section === 'pengaturan', signal)
    else if (!section) void load(signal)
  },
  () => request?.abort(),
)
