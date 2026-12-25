import { describe, expect, it } from 'vitest'
import {
  expenseAmount,
  expenseInput,
  expenseText,
  ExpenseFieldError,
} from '../../src/ui/admin/reports/expense-values'

const fields = {
  category: 'ingredients',
  amount: '1.250.000',
  note: '  Gula pasir  ',
  time: '2026-01-01T00:00:01',
}
const now = Date.parse('2025-12-31T17:00:01Z') / 1000

describe('Pencatatan pengeluaran', () => {
  it('menggunakan jam dinding WIB, nilai rupiah bulat dan catatan tanpa spasi tepi', () => {
    expect(expenseInput(fields, now)).toEqual({
      category: 'ingredients',
      amountIdr: 1250000,
      spentAt: now,
      note: 'Gula pasir',
    })
    expect(expenseAmount(' 45000 ')).toBe(45000)
    expect(expenseText('  Tercatat dua kali ', 'reason')).toBe('Tercatat dua kali')
  })
  it('menolak pecahan, grup ribuan keliru, nilai nol, negatif, dan bilangan tidak aman', () => {
    for (const amount of [
      '',
      '0',
      '1.50',
      '20.000,50',
      '30,000',
      '-15000',
      '1e5',
      '9007199254740992',
    ]) {
      expect(expenseAmount(amount)).toBeNull()
      expect(() => expenseInput({ ...fields, amount }, now)).toThrow(ExpenseFieldError)
    }
  })
  it('menolak waktu mustahil atau masa depan dan kategori di luar daftar', () => {
    expect(() => expenseInput(fields, now - 1)).toThrow(ExpenseFieldError)
    expect(() => expenseInput({ ...fields, time: '2025-02-29T10:00' }, now)).toThrow(
      ExpenseFieldError,
    )
    for (const category of ['', 'toString', '__proto__', 'unknown']) {
      expect(() => expenseInput({ ...fields, category }, now)).toThrow(ExpenseFieldError)
    }
  })
  it('memeriksa catatan dan alasan sebelum menyimpan', () => {
    for (const note of ['  ', 'x'.repeat(241), 'Ada\0teks']) {
      expect(() => expenseInput({ ...fields, note }, now)).toThrow(ExpenseFieldError)
      expect(() => expenseText(note, 'reason')).toThrow(ExpenseFieldError)
    }
  })
})
