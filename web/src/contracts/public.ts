import { z } from 'zod'
import type { OrderInput } from '../modules/orders/domain/types'

export const requestKey = z.uuidv4()
export const orderRequest = z.strictObject({
  items: z
    .array(
      z.strictObject({
        variantId: z.string().min(1).max(96),
        qty: z.number().int().min(1).max(9999),
      }),
    )
    .min(1)
    .max(100),
  purpose: z.enum(['biasa', 'acara']),
  delivery: z.enum(['ambil', 'antar']),
  neededOn: z.iso.date(),
  notes: z.string().max(500),
  catalogVersion: z.number().int().positive(),
  policyVersion: z.number().int().positive(),
  turnstileToken: z.string().max(2048),
}) satisfies z.ZodType<OrderInput & { turnstileToken: string }>
