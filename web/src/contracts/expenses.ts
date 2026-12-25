import { z } from 'zod'
import {
  expenseCategories,
  type ExpenseCategory,
  type ExpenseInput,
} from '../modules/expenses/domain/expense'
import { isReportPeriod } from '../modules/reports/domain/period'
import { financePage } from './finance'

export type {
  ExpenseEntry,
  ExpenseInput,
  ExpenseCategory,
} from '../modules/expenses/domain/expense'
export type { ExpensePage } from '../modules/expenses/application/ports'

const description = z.string().trim().min(1).max(240)
export const expenseRequest = z.strictObject({
  category: z.enum(Object.keys(expenseCategories) as ExpenseCategory[]),
  amountIdr: z.int().positive(),
  spentAt: z.int().positive(),
  note: description,
}) satisfies z.ZodType<ExpenseInput>
export const voidRequest = z.strictObject({ reason: description })
export const expenseQuery = financePage.extend({ period: z.string().refine(isReportPeriod) })
