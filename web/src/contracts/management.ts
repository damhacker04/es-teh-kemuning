import { z } from 'zod'
import type { BusinessPolicies } from '../modules/orders/domain/types'
import { distinctSizes } from '../modules/catalog/domain/product'

export const entityId = z.string().regex(/^[A-Za-z0-9_-]{1,96}$/)
const version = z.int().positive()
const text = (limit: number) => z.string().trim().min(1).max(limit)
export const archiveInput = z.strictObject({ version })

const variantInput = z.union([
  z.strictObject({ size: z.literal('pending'), volumeMl: z.null(), unitPriceIdr: z.null() }),
  z.strictObject({
    size: z.enum(['kecil', 'medium', 'besar']),
    volumeMl: z.int().min(1).max(10000),
    unitPriceIdr: z.int().min(1).max(100_000_000),
  }),
])

const productFields = z.strictObject({
  name: text(100),
  slug: z
    .string()
    .max(96)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  displayOrder: z.int().min(0).max(99999),
  photoId: entityId.nullable(),
  published: z.boolean(),
  pricesPaused: z.boolean().optional(),
  variants: z.array(variantInput).min(1).max(3).refine(distinctSizes),
})
export const productInput = productFields.refine(
  (v) => !v.pricesPaused || v.variants[0]?.size !== 'pending',
)
export const productPatch = productFields
  .partial()
  .extend({ version })
  .refine((v) => Object.keys(v).length > 1)
export type { Product, ProductInput } from '../modules/catalog/domain/product'

const timestamp = z.int().min(0).max(253402300799)
const promotionFields = z.strictObject({
  title: text(100),
  description: text(1500),
  startsAt: timestamp,
  endsAt: timestamp,
  photoId: entityId.nullable(),
  published: z.boolean(),
})
export const promotionInput = promotionFields.refine((v) => v.startsAt < v.endsAt)
export const promotionPatch = promotionFields
  .partial()
  .extend({ version })
  .refine((v) => Object.keys(v).length > 1)
export type PromotionInput = z.infer<typeof promotionInput>
export type Promotion = PromotionInput & { id: string; version: number }

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const whatsapp = z
  .string()
  .regex(/^62[1-9]\d{7,12}$/)
  .nullable()
export const settingsInput = z
  .strictObject({
    version,
    name: text(100),
    whatsappNumber: whatsapp,
    opensAt: time,
    closesAt: time,
    orderCutoff: time,
    location: text(500).nullable(),
  })
  .refine((value) => value.opensAt < value.closesAt)
export const settingsPatch = settingsInput.safeExtend({
  confirmWhatsappNumber: whatsapp.optional(),
})
export type Settings = z.infer<typeof settingsInput>
export type SettingsPatch = z.infer<typeof settingsPatch>

const days = z.int().min(0).max(365)
export const businessPolicy = z.strictObject({
  minimumMedium: z.int().min(1).max(9999),
  depositPercent: z.int().min(1).max(100),
  settlementDaysBefore: days,
  leadDaysFor50: days,
  leadDays51To200: days.nullable(),
  leadDaysOver200: days,
  specialPriceAboveMedium: z.int().min(1).max(9999),
}) satisfies z.ZodType<BusinessPolicies>
export const faqList = z
  .array(
    z.strictObject({
      question: text(180),
      answer: text(1000),
      pending: z.boolean(),
    }),
  )
  .max(30)
export const policiesInput = z.strictObject({ version, policies: businessPolicy, faq: faqList })
export type Policies = z.infer<typeof policiesInput>
