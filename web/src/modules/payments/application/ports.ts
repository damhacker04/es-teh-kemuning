import type { Balance } from '../domain/balance'

export interface Outstanding {
  openOrders: number
  outstandingIdr: number
}

export interface PaymentReader {
  balance(orderId: string): Promise<Balance | null>
  outstanding(): Promise<Outstanding>
}
