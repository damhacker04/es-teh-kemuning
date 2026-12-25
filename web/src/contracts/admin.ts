import { z } from 'zod'

export const reportMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
export const orderReference = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^D17-[A-Z0-9]{6}$/)
