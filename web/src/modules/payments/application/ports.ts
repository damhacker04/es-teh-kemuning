import type { Balance } from '../domain/balance'
import type { PaymentInput, PaymentTarget, PaymentType } from '../domain/ledger'

export interface Outstanding {
  openOrders: number
  outstandingIdr: number
}

export interface PaymentReader {
  balance(orderId: string): Promise<Balance | null>
  outstanding(): Promise<Outstanding>
  history(orderId: string, page: number, limit: number, monthWib?: string): Promise<PaymentHistory>
}

export type PaymentHistory = PaymentOrder &
  Balance & {
    page: number
    limit: number
    total: number
    receivedCount: number
    monthWib: string
    monthNetIdr: number
    payments: PaymentEntry[]
  }

export interface PaymentOrder {
  orderId: string
  reference: string
  version: number
  status: string
  depositDueIdr: number | null
  finalAmountIdr: number | null
  netPaidIdr: number
}

export interface PaymentOperation {
  orderId: string
  key: string
  actorId: string
  input: PaymentInput
}

export interface PaymentEntry {
  id: string
  orderId: string
  type: PaymentType
  amountIdr: number
  actorId: string
  paidAt: number
  recordedAt: number
  version: number | null
  reason: string | null
  merchantReference: string | null
  relatedPaymentId: string | null
  relatedReference: string | null
  correctedIdr: number
  refundableIdr: number | null
  // Saat mengoreksi pengembalian, yang dibatasi ialah sisa dana penerimaan asal.
  availableIdr: number | null
}

export interface PaymentLedger {
  findOperation(key: string): Promise<PaymentEntry | null>
  order(orderId: string): Promise<PaymentOrder | null>
  target(orderId: string, paymentId: string): Promise<PaymentTarget | null>
  append(operation: PaymentOperation): Promise<string>
}
