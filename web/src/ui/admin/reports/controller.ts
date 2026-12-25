import type { ReportOverview } from '../../../contracts/report-view'
import { isReportPeriod } from '../../../modules/reports/domain/period'
import { element, textNode } from '../../shared/display'
import { adminRequest } from '../api'
import { button, node, problem } from '../orders/presentation'
import { serverNow } from '../session'
import { wibInput } from '../wib-time'
import { downloadReport } from './csv'
import { renderSales, renderSummary } from './display'
import { startExpenses } from './expenses'
import { currentPeriod, periodLabel, resizePeriod, stepPeriod } from './period'
import { trendView } from './trend'

const labels = {
  4: ['number', '1970', 'Tahun ini'],
  7: ['month', '1970-01', 'Bulan ini'],
  10: ['date', '1970-01-01', 'Hari ini'],
} as const

export function startReports(session: AbortSignal) {
  const input = element<HTMLInputElement>('report-period')
  const modes = document.querySelectorAll<HTMLButtonElement>('#reports button[data-length]')
  const prev = element<HTMLButtonElement>('report-prev')
  const next = element<HTMLButtonElement>('report-next')
  const current = element<HTMLButtonElement>('report-current')
  const csv = element<HTMLButtonElement>('report-export')
  const results = element('results')
  const message = element('report-message')
  const chart = trendView()
  const initial = new URLSearchParams(location.search).get('period') ?? ''
  let following = !isReportPeriod(initial) || initial > currentPeriod(serverNow(), initial.length)
  let period = following ? currentPeriod(serverNow(), 7) : initial
  let page = 1
  let request: AbortController | undefined
  let pending = false
  const expenses = startExpenses(
    session,
    (spentAt) => {
      const value = currentPeriod(spentAt, period.length)
      if (value !== period) select(value, false)
      else reload(false)
    },
    () => void load(false),
  )
  element('report-add').onclick = () => expenses.open()

  function controls() {
    const [type, min, label] = labels[period.length as keyof typeof labels]
    const now = serverNow()
    const latest = currentPeriod(now, period.length)
    for (const mode of modes)
      mode.setAttribute('aria-pressed', String(Number(mode.dataset.length) === period.length))
    input.type = type
    input.min = min
    input.max = latest
    input.placeholder = period.length === 7 ? 'YYYY-MM' : 'YYYY-MM-DD'
    input.value = period
    prev.disabled = period === min
    next.disabled = period >= latest
    current.textContent = label
    element('report-range').textContent = periodLabel(period, now) + ' · WIB'
  }

  async function load(reset: boolean, background = false) {
    request?.abort()
    request = new AbortController()
    const signal = AbortSignal.any([request.signal, session])
    const query = new URLSearchParams({ period, page: String(page), limit: '5' })
    pending = true
    csv.disabled = true
    csv.onclick = null
    results.setAttribute('aria-busy', 'true')
    if (reset) results.hidden = true
    if (!background) message.replaceChildren(textNode('p', 'Memuat laporan…'))
    try {
      const data = await adminRequest<ReportOverview>('/api/reports/overview?' + query, { signal })
      if (signal.aborted) return
      if (period !== data.period || data.page !== page) throw new Error('Periode tidak sesuai')
      if (!data.rows.length && page > 1) {
        go(1)
        return
      }
      // Jangan ekspor jam, hari, atau bulan mendatang sebagai transaksi bernilai nol.
      const now = wibInput(serverNow())
      if (now.startsWith(period))
        data.trend = data.trend.filter(
          ({ key }) => key <= (key.length === 2 ? now.slice(11, 13) : now.slice(0, key.length)),
        )
      renderSummary(data)
      chart(data)
      renderSales(data, go, reset)
      results.hidden = false
      message.replaceChildren()
      csv.onclick = () => downloadReport(data)
      csv.disabled = false
    } catch (error) {
      if (signal.aborted) return
      results.hidden = true
      const issue = node('p', 'error', problem(error))
      issue.setAttribute('role', 'alert')
      message.replaceChildren(
        issue,
        button('Coba lagi', 'report-retry', () => reload(true), true),
      )
    } finally {
      if (!signal.aborted) {
        pending = false
        results.removeAttribute('aria-busy')
      }
    }
  }

  function go(n: number) {
    page = n
    element('sales-title').focus()
    void load(false)
  }
  function reload(reset: boolean, background = false) {
    expenses.load(period)
    void load(reset, background)
  }

  function select(value: string | null, auto: boolean) {
    if (!value || !isReportPeriod(value) || value > currentPeriod(serverNow(), value.length)) {
      controls()
      return
    }
    if (expenses.editing() && value !== period) {
      controls()
      message.replaceChildren(
        node('p', 'notice', 'Simpan atau tutup isian pengeluaran sebelum mengganti periode.'),
      )
      return
    }
    const reset = value !== period
    period = value
    following = auto
    if (reset) page = 1
    history.replaceState(null, '', '/laporan?period=' + period)
    controls()
    reload(reset)
  }

  for (const mode of modes)
    mode.onclick = () => {
      const length = Number(mode.dataset.length)
      const value = resizePeriod(period, length, serverNow())
      select(value, value === currentPeriod(serverNow(), length))
    }
  prev.onclick = () => select(stepPeriod(period, -1), false)
  next.onclick = () => select(stepPeriod(period, 1), false)
  current.onclick = () => select(currentPeriod(serverNow(), period.length), true)
  input.onchange = () => {
    if (input.validity.valid && input.value.length === period.length && isReportPeriod(input.value))
      select(input.value, false)
    else {
      message.replaceChildren(
        node('p', 'error', 'Pilih periode yang valid dari tahun 1970 sampai hari ini.'),
      )
      controls()
    }
  }
  controls()
  reload(true)

  return () => {
    if (session.aborted || pending) return
    const today = currentPeriod(serverNow(), period.length)
    if (document.activeElement !== input) {
      if (following && period !== today && !expenses.editing()) return select(today, true)
      controls()
    }
    if (expenses.editing()) void load(false, true)
    else reload(false, true)
  }
}
