import { z } from 'zod'
import type { PaymentInput } from '../modules/payments/domain/ledger'
import { reportMonth } from './admin'

export const financeId = z.string().regex(/^[A-Za-z0-9_-]{1,96}$/)
export const paymentRequest = z.strictObject({
  version: z
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER - 1),
  type: z.enum(['deposit', 'settlement', 'refund', 'adjustment']),
  amountIdr: z.int(),
  merchantVerified: z.literal(true),
  paidAt: z.int().positive(),
  merchantReference: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9_.:/+#-]+$/)
    .toUpperCase()
    .optional(),
  relatedPaymentId: financeId.optional(),
  reason: z.string().trim().min(1).max(500).optional(),
}) satisfies z.ZodType<PaymentInput>

export const financePage = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})
export const monthlyQuery = financePage.extend({ month: reportMonth.optional() })
export const balanceQuery = financePage.extend({
  kind: z.enum(['due', 'overpaid', 'cancelled']).optional(),
})
