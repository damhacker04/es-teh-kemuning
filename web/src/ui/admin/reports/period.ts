import { isReportPeriod, reportRange } from '../../../modules/reports/domain/period'
import { wibInput } from '../wib-time'
import { dateLabel } from '../orders/presentation'
import { monthLabel } from '../payments/display'

export const currentPeriod = (now: number, length: number) => wibInput(now).slice(0, length)

export function stepPeriod(period: string, direction: -1 | 1) {
  const { start, end } = reportRange(period)
  const next = currentPeriod(direction === 1 ? end : start - 1, period.length)
  return isReportPeriod(next) ? next : null
}

export function resizePeriod(period: string, length: number, now: number) {
  if (length <= period.length) return period.slice(0, length)
  const current = currentPeriod(now, length)
  return current.startsWith(period) ? current : (period + '-01-01').slice(0, length)
}

export function periodLabel(period: string, now: number) {
  if (period.length === 10) return dateLabel(period)
  if (period.length === 4) return 'Tahun ' + period
  const today = currentPeriod(now, 10)
  const last = today.startsWith(period) ? today : currentPeriod(reportRange(period).end - 1, 10)
  const day = Number(last.slice(-2))
  return (day === 1 ? '1 ' : '1–' + day + ' ') + monthLabel(period)
}

export function bucketLabel(key: string) {
  if (key.length === 2) return key + '.00'
  if (key.length === 7) return monthLabel(key).slice(0, 3)
  return dateLabel(key).slice(0, -5)
}
