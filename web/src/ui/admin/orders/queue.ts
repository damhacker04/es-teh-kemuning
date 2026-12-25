import type { OrderQueue } from '../../../contracts/order-view'
import { wibDay } from '../../../shared/wib'
import { element } from '../../shared/display'
import { adminRequest } from '../api'
import { serverNow } from '../session'
import { problem, renderRows } from './presentation'

type Page = Awaited<ReturnType<OrderQueue['list']>>

export function orderList(signal: AbortSignal) {
  const form = element<HTMLFormElement>('lookup')
  const reference = element<HTMLInputElement>('reference')
  const status = element<HTMLSelectElement>('filter-status')
  const from = element<HTMLInputElement>('filter-from')
  const to = element<HTMLInputElement>('filter-to')
  const earlier = element<HTMLButtonElement>('earlier')
  const later = element<HTMLButtonElement>('later')
  const message = element('status')
  const results = element('order-results')
  let pending: AbortController | undefined
  let page = 1
  let filter = new URLSearchParams()

  function feedback(value: string, error = false) {
    message.classList.toggle('error', error)
    message.textContent = value
  }
  function clear() {
    pending?.abort()
    results.hidden = true
    renderRows([])
  }

  async function load(n: number, scroll = false) {
    clear()
    page = n
    feedback('Memuat antrean…')
    const controller = new AbortController()
    pending = controller
    const active = AbortSignal.any([signal, controller.signal])
    const params = new URLSearchParams(filter)
    params.set('page', String(n))
    if (scroll) message.focus()
    try {
      const data = await adminRequest<Page>('/api/orders?' + params, { signal: active })
      if (active.aborted) return
      if (!data.orders.length && n > 1 && data.total) {
        void load(Math.ceil(data.total / data.limit), scroll)
        return
      }
      if (!data.total) {
        feedback(
          filter.size
            ? 'Pesanan tidak ditemukan. Periksa kode, status, atau tanggal kebutuhan.'
            : 'Belum ada pesanan.',
        )
        return
      }
      const position = (n - 1) * data.limit
      const count =
        data.total > data.limit
          ? position + 1 + '–' + (position + data.orders.length) + ' dari '
          : ''
      feedback(count + data.total + ' pesanan · Diurutkan menurut prioritas dan tanggal kebutuhan.')
      renderRows(data.orders)
      results.hidden = false
      earlier.disabled = n === 1
      later.disabled = n * data.limit >= data.total
      element('page-number').textContent = n + ' / ' + Math.ceil(data.total / data.limit)
      element('pager').hidden = data.total <= data.limit
    } catch (error) {
      if (!active.aborted) feedback(problem(error), true)
    }
  }

  function search() {
    reference.value = reference.value.trim().toUpperCase()
    if (reference.value && !/^D17-[A-Z0-9]{6}$/.test(reference.value)) {
      clear()
      feedback('Periksa kode permintaan, misalnya D17-K7M4P9.', true)
      reference.focus()
      return
    }
    if (from.value && to.value && from.value > to.value) {
      clear()
      feedback('Tanggal akhir harus sama atau setelah tanggal awal.', true)
      to.focus()
      return
    }
    filter = new URLSearchParams()
    for (const [key, val] of Object.entries({
      reference: reference.value,
      status: status.value,
      from: from.value,
      to: to.value,
    }))
      if (val) filter.set(key, val)
    void load(1)
  }
  function reset() {
    reference.value = status.value = from.value = to.value = ''
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    search()
  }
  form.onreset = (event) => {
    event.preventDefault()
    reset()
    search()
  }
  earlier.onclick = () => void load(page - 1, true)
  later.onclick = () => void load(page + 1, true)
  for (const control of form.querySelectorAll<
    HTMLInputElement | HTMLButtonElement | HTMLSelectElement
  >('input,button,select'))
    control.disabled = false

  return {
    clear,
    show(hash: string, code?: string) {
      if (code || hash === '#permintaan' || hash === '#hari-ini') {
        reset()
        if (code) reference.value = code
        else if (hash === '#permintaan') status.value = 'requested'
        else from.value = to.value = wibDay(new Date(serverNow() * 1000)).date
        search()
        return
      }
      reference.value = filter.get('reference') ?? ''
      status.value = filter.get('status') ?? ''
      from.value = filter.get('from') ?? ''
      to.value = filter.get('to') ?? ''
      void load(page)
    },
  }
}
