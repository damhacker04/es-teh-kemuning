import type { ExpenseCategory } from '../../expenses/domain/expense'
import type { PaymentType } from '../../payments/domain/ledger'
import { reportRange } from '../domain/period'
import {
  summarize,
  type ExpenseActivity,
  type PaymentActivity,
  type SalesActivity,
} from '../domain/totals'
import type { BalanceTotal, SaleRow } from './ports'

export interface ReportSale extends SaleRow {
  cups: number
  netPaidIdr: number
  balanceIdr: number
  paymentCount: number
  payments: { id: string; type: PaymentType; paidAt: number; amountIdr: number }[]
}

export interface ExpenseBreakdown {
  category: ExpenseCategory
  count: number
  amountIdr: number
}

export interface ReportSnapshot {
  sales: (SalesActivity & { key: string })[]
  payments: (PaymentActivity & { key: string })[]
  expenses: (ExpenseActivity & { key: string })[]
  categories: ExpenseBreakdown[]
  balances: BalanceTotal
  rows: ReportSale[]
}

export interface OverviewReader {
  snapshot(
    range: { start: number; end: number },
    interval: ReportInterval,
    page: number,
    limit: number,
  ): Promise<ReportSnapshot>
}

export type ReportInterval = 'hour' | 'day' | 'month'

export async function reportOverview(
  reader: OverviewReader,
  period: string,
  page: number,
  limit: number,
) {
  const interval = period.length === 4 ? 'month' : period.length === 7 ? 'day' : 'hour'
  const { sales, payments, expenses, categories, balances, rows } = await reader.snapshot(
    reportRange(period),
    interval,
    page,
    limit,
  )
  const { totals, trend } = summarize(period, [...sales, ...payments, ...expenses])
  return {
    period,
    totals,
    trend,
    categories,
    balances,
    page,
    limit,
    total: totals.completedOrders,
    rows,
  }
}

export type ReportOverview = Awaited<ReturnType<typeof reportOverview>>
