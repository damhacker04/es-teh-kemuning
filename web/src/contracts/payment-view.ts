import type { ReportReader } from '../modules/reports/application/ports'

export type { PaymentHistory } from '../modules/payments/application/ports'
export type CashPage = Awaited<ReturnType<ReportReader['cashflow']>>
export type BalancePage = Awaited<ReturnType<ReportReader['balances']>>
export type { BalanceKind } from '../modules/reports/application/ports'
