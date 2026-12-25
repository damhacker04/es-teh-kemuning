import { z } from 'zod'
import { orderReference } from './admin'
import { orderRequest } from './public'
import { entityId } from './management'
import { timeWib } from '../modules/orders/domain/types'

const neededTime = z.string().regex(timeWib).nullable().optional()
export const manualOrder = orderRequest.omit({ turnstileToken: true }).extend({
  manualChannel: z.enum(['whatsapp', 'stand']).optional(),
  neededTime,
})
const statuses = ['preparing', 'ready', 'completed', 'rejected', 'expired', 'cancelled'] as const
const calendar = z.iso.date()
const positive = z.int().positive()
const reason = z.string().trim().min(1).max(500)

export const listOrders = z
  .strictObject({
    reference: orderReference.optional(),
    status: z.enum(['requested', 'confirmed', ...statuses]).optional(),
    date: calendar.optional(),
    from: calendar.optional(),
    to: calendar.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(
    (query) =>
      !(query.date && (query.from || query.to)) &&
      !(query.from && query.to && query.from > query.to),
  )

export const confirmRequest = z.strictObject({
  version: positive,
  neededOn: calendar.optional(),
  neededTime,
  shippingIdr: z.int().nonnegative(),
  adjustmentIdr: z.int().default(0),
  adjustmentReason: reason.optional(),
  finalAmountIdr: positive.optional(),
  depositDueIdr: z.int().nonnegative().nullable().optional(),
  depositBasis: z.enum(['withShipping', 'withoutShipping']).optional(),
  resolutions: z
    .array(
      z.strictObject({
        itemId: entityId,
        size: z.enum(['kecil', 'medium', 'besar']),
        unitPriceIdr: positive.max(100_000_000),
      }),
    )
    .max(100)
    .default([]),
})

export const transitionRequest = z.strictObject({
  version: positive,
  status: z.enum(statuses),
  reason: reason.optional(),
})
