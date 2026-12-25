import type { ExpenseInput } from '../../../contracts/expenses'
import {
  checkDescription,
  expenseCategories,
  type ExpenseCategory,
} from '../../../modules/expenses/domain/expense'
import { MutationError } from '../../../shared/errors'
import { wibEpoch } from '../wib-time'

interface Fields {
  category: string
  amount: string
  time: string
  note: string
}

export class ExpenseFieldError extends Error {
  constructor(
    readonly field: keyof Fields | 'reason',
    message: string,
  ) {
    super(message)
  }
}

export function expenseAmount(input: string) {
  const value = input.trim()
  if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(value)) return null
  const amount = Number(value.replaceAll('.', ''))
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null
}

export function expenseText(input: string, field: 'note' | 'reason') {
  const value = input.trim()
  try {
    checkDescription(value)
  } catch (cause) {
    if (!(cause instanceof MutationError)) throw cause
    throw new ExpenseFieldError(
      field,
      field === 'reason'
        ? 'Tulis alasan pembatalan dalam 1–240 karakter.'
        : 'Tulis catatan pengeluaran dalam 1–240 karakter.',
    )
  }
  return value
}

function isCategory(value: string): value is ExpenseCategory {
  return Object.hasOwn(expenseCategories, value)
}

export function expenseInput(fields: Fields, now: number): ExpenseInput {
  if (!isCategory(fields.category))
    throw new ExpenseFieldError('category', 'Pilih kategori pengeluaran.')
  const amountIdr = expenseAmount(fields.amount)
  if (!amountIdr)
    throw new ExpenseFieldError('amount', 'Isi rupiah bulat lebih dari nol, misalnya 45.000.')
  const spentAt = wibEpoch(fields.time)
  if (!spentAt || spentAt > now)
    throw new ExpenseFieldError('time', 'Isi waktu pengeluaran yang sudah terjadi dalam WIB.')
  return { category: fields.category, amountIdr, spentAt, note: expenseText(fields.note, 'note') }
}
