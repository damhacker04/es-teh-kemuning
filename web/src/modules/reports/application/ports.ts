import type { PaymentType } from '../../payments/domain/ledger'

export type BalanceKind = 'due' | 'overpaid' | 'cancelled'

export interface MonthlyReport {
  monthWib: string
  completedOrders: number
  salesIdr: number
  receivedIdr: number
  refundsIdr: number
  adjustmentsIdr: number
  netCashIdr: number
}

interface OrderRef {
  orderId: string
  reference: string
}

export interface SaleRow extends OrderRef {
  completedAt: number
  finalAmountIdr: number
  shippingIdr: number
}
export interface CashRow extends OrderRef {
  id: string
  type: PaymentType
  amountIdr: number
  paidAt: number
  merchantReference: string | null
  relatedPaymentId: string | null
  reason: string | null
}
export interface BalanceRow extends OrderRef {
  kind: BalanceKind
  status: string
  neededOn: string
  finalAmountIdr: number
  netPaidIdr: number
  balanceIdr: number | null
}

interface Page<T> {
  page: number
  limit: number
  total: number
  rows: T[]
}

export type SalesTotal = Pick<MonthlyReport, 'completedOrders' | 'salesIdr'>
export type CashTotal = Pick<
  MonthlyReport,
  'receivedIdr' | 'refundsIdr' | 'adjustmentsIdr' | 'netCashIdr'
>
export interface BalanceTotal {
  openOrders: number
  outstandingIdr: number
  overpaidOrders: number
  overpaidIdr: number
  cancelledOrders: number
  cancelledIdr: number
}

export interface ReportReader {
  monthly(monthWib: string): Promise<MonthlyReport>
  sales(
    monthWib: string,
    page: number,
    limit: number,
  ): Promise<SalesTotal & Page<SaleRow> & { monthWib: string }>
  cashflow(
    monthWib: string,
    page: number,
    limit: number,
  ): Promise<CashTotal & Page<CashRow> & { monthWib: string }>
  balances(
    page: number,
    limit: number,
    kind?: BalanceKind,
  ): Promise<BalanceTotal & Page<BalanceRow>>
}
