import type { BalancePage, CashPage, BalanceKind } from '../../../contracts/payment-view'
import type { OrderQueue } from '../../../contracts/order-view'
import { wibDay } from '../../../shared/wib'
import { element, textNode } from '../../shared/display'
import { adminRequest } from '../api'
import { serverNow } from '../session'
import { button, dateLabel, link, node, problem, timestamp } from '../orders/presentation'
import { ledgerUrl } from './actions'
import { amountLine, entryContent, monthLabel, names, pager, signed } from './display'

const kindLabels: Record<BalanceKind, string> = {
  due: 'Belum lunas',
  overpaid: 'Kelebihan bayar',
  cancelled: 'Dana pesanan batal',
}
const monthNow = () => wibDay(new Date(serverNow() * 1000)).date.slice(0, 7)

function summary(data: CashPage) {
  const amounts = node('dl', 'cash-amounts')
  amountLine(amounts, 'Penerimaan', signed(data.receivedIdr))
  amountLine(amounts, 'Pengembalian', signed(data.refundsIdr))
  amountLine(amounts, 'Koreksi', signed(data.adjustmentsIdr))
  const info = node('div', 'cash-net')
  info.append(
    node('p', 'cash-caption', 'Kas bersih QRIS · ' + monthLabel(data.monthWib)),
    textNode('strong', signed(data.netCashIdr)),
    textNode('small', data.total + ' transaksi · Sebelum biaya usaha'),
  )
  element('cash-totals').replaceChildren(info, amounts)
}

function reconcile(data: BalancePage) {
  const values = node('dl', 'money-values')
  amountLine(values, 'Belum lunas (' + data.openOrders + ')', signed(data.outstandingIdr))
  amountLine(values, 'Kelebihan bayar (' + data.overpaidOrders + ')', signed(data.overpaidIdr))
  amountLine(values, 'Dana pesanan batal (' + data.cancelledOrders + ')', signed(data.cancelledIdr))
  element('balance-summary').replaceChildren(values)
}

export function overview(session: AbortSignal) {
  const field = element<HTMLInputElement>('payment-code')
  const find = element<HTMLButtonElement>('payment-find')
  const status = element('payment-search-result')
  const period = element<HTMLInputElement>('cash-period')
  const now = element<HTMLButtonElement>('cash-now')
  const filter = element<HTMLSelectElement>('balance-kind')
  const cash = element('cash-entries')
  const due = element('balance-entries')
  const requested = new URLSearchParams(location.search).get('month') ?? ''
  let month = /^(?:19[7-9]\d|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(requested) ? requested : '',
    kind = '',
    cashPage = 1,
    balancePage = 1
  let cashJob: AbortController | undefined
  let balanceJob: AbortController | undefined
  let searchJob: AbortController | undefined
  let visible = false

  function loading(target: HTMLElement) {
    target.replaceChildren(textNode('p', 'Memuat data…'))
    target.setAttribute('aria-busy', 'true')
  }
  function failed(target: HTMLElement, error: unknown, reload: () => void) {
    const message = node('p', 'error', problem(error))
    message.setAttribute('role', 'alert')
    target.replaceChildren(message, button('Coba lagi', target.id + '-retry', reload, true))
  }
  async function loadCash(page: number) {
    cashJob?.abort()
    cashJob = new AbortController()
    const signal = AbortSignal.any([session, cashJob.signal])
    cashPage = page
    loading(cash)
    const banner = element('cash-totals')
    banner.hidden = true
    try {
      const params = new URLSearchParams({
        month: month || monthNow(),
        page: String(page),
        limit: '10',
      })
      const data = await adminRequest<CashPage>('/api/reports/cashflow?' + params, { signal })
      if (signal.aborted) return
      if (page > 1 && !data.rows.length) return void loadCash(1)
      summary(data)
      banner.hidden = false
      cash.replaceChildren()
      if (!data.total) cash.append(textNode('p', 'Belum ada transaksi pada bulan ini.'))
      for (const row of data.rows) {
        const go = link('', ledgerUrl(row.orderId), 'cash-row')
        const title = node('span', 'cash-code', row.reference)
        const details = entryContent(
          names[row.type],
          row.amountIdr,
          timestamp(row.paidAt),
          row.merchantReference,
        )
        details.prepend(title)
        go.append(details)
        cash.append(go)
      }
      pager(cash, 'cash', data, (n) => {
        element('cash-title').focus()
        void loadCash(n)
      })
    } catch (error) {
      if (!signal.aborted) failed(cash, error, () => void loadCash(page))
    } finally {
      if (!signal.aborted) cash.removeAttribute('aria-busy')
    }
  }

  async function loadBalances(page: number) {
    balanceJob?.abort()
    balanceJob = new AbortController()
    const signal = AbortSignal.any([session, balanceJob.signal])
    balancePage = page
    loading(due)
    element('balance-summary').replaceChildren()
    try {
      const params = new URLSearchParams({ page: String(page), limit: '10' })
      if (kind) params.set('kind', kind)
      const data = await adminRequest<BalancePage>('/api/reports/balances?' + params, { signal })
      if (signal.aborted) return
      if (page > 1 && !data.rows.length) return void loadBalances(1)
      reconcile(data)
      due.replaceChildren()
      if (!data.total) due.append(textNode('p', 'Tidak ada pesanan untuk diperiksa.'))
      for (const row of data.rows) {
        const go = link('', ledgerUrl(row.orderId), 'cash-row')
        const amount = row.kind === 'cancelled' ? row.netPaidIdr : Math.abs(row.balanceIdr!)
        const details = entryContent(
          row.reference,
          amount,
          kindLabels[row.kind] + ' · ' + dateLabel(row.neededOn),
          null,
        )
        details.querySelector('strong:last-child')?.classList.replace('cash-credit', 'cash-review')
        go.append(details)
        due.append(go)
      }
      pager(due, 'balance', data, (n) => {
        filter.focus()
        void loadBalances(n)
      })
    } catch (error) {
      if (!signal.aborted) failed(due, error, () => void loadBalances(page))
    } finally {
      if (!signal.aborted) due.removeAttribute('aria-busy')
    }
  }

  function cancelSearch() {
    searchJob?.abort()
    find.disabled = false
    status.textContent = ''
  }
  async function search() {
    cancelSearch()
    const code = field.value.trim().toUpperCase()
    if (!/^D17-[A-Z0-9]{6}$/.test(code)) {
      status.textContent = 'Masukkan kode pesanan lengkap, misalnya D17-K7M4P9.'
      field.focus()
      return
    }
    field.value = code
    find.disabled = true
    status.textContent = 'Mencari pesanan…'
    searchJob = new AbortController()
    const signal = AbortSignal.any([session, searchJob.signal])
    try {
      const data = await adminRequest<Awaited<ReturnType<OrderQueue['list']>>>(
        '/api/orders?reference=' + encodeURIComponent(code),
        { signal },
      )
      if (signal.aborted) return
      const order = data.orders.find((row) => row.reference === code)
      if (order) location.assign(ledgerUrl(order.id))
      else status.textContent = 'Kode tidak ditemukan. Periksa kembali kode pesanan.'
    } catch (error) {
      if (!signal.aborted) status.textContent = problem(error)
    } finally {
      if (!signal.aborted) find.disabled = false
    }
  }
  element('payment-search').onsubmit = (event) => {
    event.preventDefault()
    if (!find.disabled) void search()
  }
  field.oninput = cancelSearch
  const updatePeriod = () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period.value) || !period.validity.valid) {
      period.reportValidity()
      period.value = month || monthNow()
      return
    }
    month = period.value
    void loadCash(1)
  }
  period.onchange = updatePeriod
  now.onclick = () => {
    month = ''
    period.value = monthNow()
    void loadCash(1)
  }
  filter.onchange = () => {
    kind = filter.value
    void loadBalances(1)
  }
  function refresh() {
    if (!visible || session.aborted) return
    // Jangan timpa bulan yang sedang diketik saat sesi dan saldo diperbarui.
    if (document.activeElement !== period) period.value = month || monthNow()
    void loadCash(cashPage)
    void loadBalances(balancePage)
  }
  return {
    show(outstanding: boolean) {
      visible = true
      field.disabled = find.disabled = period.disabled = now.disabled = filter.disabled = false
      if (outstanding) {
        filter.value = kind = 'due'
        balancePage = 1
        element('payment-attention').querySelector('h2')?.focus()
      }
      refresh()
    },
    refresh,
    hide() {
      visible = false
      cancelSearch()
      cashJob?.abort()
      balanceJob?.abort()
    },
  }
}
