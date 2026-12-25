import { element, money, textNode } from '../shared/display'
import { sizeName } from '../storefront/catalog'
import type { Variant } from '../../modules/orders/domain/types'
import { requireAccess, startSession } from './session'

interface Queue {
  orders: { reference: string; neededOn: string; status: string }[]
}

interface Dashboard extends Queue {
  pending: number
  today: number
  cashIdr: number
  depositPending: number
  settlementDue: number
}

const statuses: Record<string, string> = {
  requested: 'Permintaan baru',
  confirmed: 'Terkonfirmasi',
  preparing: 'Diproses',
  ready: 'Siap',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
  expired: 'Kedaluwarsa',
  rejected: 'Ditolak',
}

const section = element('main').dataset.section
class AdminError extends Error {}

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, { cache: 'no-store', redirect: 'manual', signal })
  signal.throwIfAborted()
  requireAccess(response)
  if (response.status === 422) throw new AdminError('Periksa kembali kode permintaan.')
  if (!response.ok) throw new AdminError('Data belum tersedia. Muat ulang untuk mencoba lagi.')
  const data: T = await response.json()
  signal.throwIfAborted()
  return data
}

async function queue(signal: AbortSignal, reference: string, page: number) {
  let data: Queue
  if (!section) {
    const dashboard = await read<Dashboard>('dashboard', signal)
    element('pending').textContent = String(dashboard.pending)
    element('today').textContent = String(dashboard.today)
    element('cashIdr').textContent = money(dashboard.cashIdr)
    const notices = []
    if (dashboard.depositPending) notices.push(dashboard.depositPending + ' pesanan menunggu DP')
    if (dashboard.settlementDue)
      notices.push(dashboard.settlementDue + ' pelunasan jatuh tempo atau lewat waktu')
    element('due').hidden = !notices.length
    element('due').textContent = notices.join(' · ')
    data = dashboard
  } else {
    const query = new URLSearchParams({ page: String(page) })
    if (reference) query.set('reference', reference)
    const list = await read<Queue & { page: number; limit: number; total: number }>(
      'orders?' + query,
      signal,
    )
    if (signal.aborted) return ''
    data = list
    const earlier = element<HTMLButtonElement>('earlier')
    const later = element<HTMLButtonElement>('later')
    earlier.disabled = page <= 1
    later.disabled = page * list.limit >= list.total
    earlier.onclick = () => void load(reference, page - 1)
    later.onclick = () => void load(reference, page + 1)
    element('pager').hidden = list.total <= list.limit
  }
  for (const order of data.orders) {
    const row = document.createElement('div')
    row.replaceChildren(
      textNode('strong', order.reference),
      textNode('span', order.neededOn),
      textNode('span', statuses[order.status] ?? order.status),
    )
    element('orders').appendChild(row)
  }
  if (data.orders.length) return 'Kode permintaan dan tanggal kebutuhan'
  return reference ? 'Kode permintaan tidak ditemukan.' : 'Belum ada pesanan dalam antrean.'
}

async function products(signal: AbortSignal) {
  const { variants } = await read<{ variants: Variant[] }>('products', signal)
  for (const variant of variants) {
    const row = document.createElement('div')
    row.className = 'variant'
    row.replaceChildren(
      textNode('strong', variant.productName),
      textNode('span', sizeName(variant)),
      textNode('strong', money(variant.unitPriceIdr)),
    )
    element('results').appendChild(row)
  }
  return variants.length ? variants.length + ' varian di katalog' : 'Belum ada produk di katalog.'
}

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
    read<Cashflow>('reports/cashflow', signal),
    read<Outstanding>('reports/balances', signal),
    section === 'laporan' ? read<Sales>('reports/sales', signal) : null,
  ])
  if (sales && sales.monthWib !== cash.monthWib) {
    throw new AdminError('Periode laporan berubah. Muat ulang untuk melihat bulan terbaru.')
  }
  const results = element('results')
  function line(label: string, value: string) {
    const row = document.createElement('div')
    row.replaceChildren(textNode('span', label), textNode('strong', value))
    results.appendChild(row)
  }
  if (sales) {
    results.appendChild(textNode('h3', 'Penjualan'))
    line('Pesanan selesai', String(sales.completedOrders))
    line('Nilai pesanan selesai', money(sales.salesIdr))
  }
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

async function load(reference = '', page = 1) {
  request?.abort()
  request = new AbortController()
  const { signal } = request
  const message = element('status')
  const rows = document.getElementById('orders') ?? element('results')
  rows.replaceChildren()
  if (section === 'pesanan') element('pager').hidden = true
  message.textContent = 'Memuat data…'
  try {
    if (section === 'produk') message.textContent = await products(signal)
    else if (section === 'laporan' || section === 'pembayaran')
      message.textContent = await report(signal)
    else {
      const result = await queue(signal, reference, page)
      if (!signal.aborted) message.textContent = result
    }
  } catch (error) {
    if (signal.aborted) return
    rows.replaceChildren()
    message.textContent =
      error instanceof AdminError
        ? error.message
        : 'Data toko belum dapat dimuat. Periksa koneksi dan akses akun.'
  }
}

const search = document.getElementById('lookup')
if (search) {
  search.onsubmit = (event) => {
    event.preventDefault()
    void load(element<HTMLInputElement>('reference').value.trim().toUpperCase())
  }
  search.onreset = () => {
    void load()
  }
  // Hindari submit bawaan browser sebelum pendengar formulir terpasang.
  for (const control of search.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
    'input, button',
  )) {
    control.disabled = false
  }
}
startSession(
  () => {
    if (document.getElementById('status')) void load()
  },
  () => request?.abort(),
)
