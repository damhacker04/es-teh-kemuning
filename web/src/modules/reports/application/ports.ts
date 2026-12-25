export interface MonthlyReport {
  monthWib: string
  completedOrders: number
  salesIdr: number
  receivedIdr: number
  refundsIdr: number
  adjustmentsIdr: number
  netCashIdr: number
}

export interface ReportReader {
  monthly(monthWib: string): Promise<MonthlyReport>
}
