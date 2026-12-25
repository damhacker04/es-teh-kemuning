import { MutationError } from '../../../shared/errors'

export const expenseCategories = {
  ingredients: 'Bahan baku',
  packaging: 'Kemasan',
  transport: 'Transportasi',
  wages: 'Gaji',
  utilities: 'Utilitas',
  fees: 'Biaya layanan',
  other: 'Lainnya',
} as const

export type ExpenseCategory = keyof typeof expenseCategories

export interface ExpenseInput {
  category: ExpenseCategory
  amountIdr: number
  spentAt: number
  note: string
}

export interface ExpenseEntry extends ExpenseInput {
  id: string
  voidedAt: number | null
  voidReason: string | null
}

export function checkDescription(text: string) {
  if (!text.trim() || text.length > 240 || text.includes('\0'))
    throw new MutationError(422, 'Tuliskan keterangan dalam 1–240 karakter.')
}

export function checkExpense(input: ExpenseInput, now: number) {
  if (!Object.hasOwn(expenseCategories, input.category))
    throw new MutationError(422, 'Pilih kategori pengeluaran.')
  if (!Number.isSafeInteger(input.amountIdr) || input.amountIdr <= 0)
    throw new MutationError(422, 'Masukkan pengeluaran dalam rupiah bulat lebih dari nol.')
  if (!Number.isSafeInteger(input.spentAt) || input.spentAt <= 0 || input.spentAt > now)
    throw new MutationError(422, 'Waktu pengeluaran tidak boleh di masa depan.')
  checkDescription(input.note)
}
