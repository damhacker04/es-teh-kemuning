import { MutationError } from '../../../shared/errors'
import { checkDescription, checkExpense } from '../domain/expense'
import type { ExpenseCommand, ExpenseLedger } from './ports'

export async function recordExpense(ledger: ExpenseLedger, command: ExpenseCommand, now: number) {
  async function replay() {
    const previous = await ledger.findOperation(command.key)
    if (!previous) return null
    const { actorId, kind, entry } = previous
    const matches =
      command.kind === 'void'
        ? command.id === entry.id && command.reason === entry.voidReason
        : command.input.category === entry.category &&
          command.input.amountIdr === entry.amountIdr &&
          command.input.spentAt === entry.spentAt &&
          command.input.note === entry.note
    if (actorId !== command.actorId || kind !== command.kind || !matches)
      throw new MutationError(409, 'Kunci pengiriman telah digunakan untuk operasi lain.')
    // Tampilkan juga pembatalan jika terjadi setelah pencatatan pertama.
    return { created: false, entry }
  }
  const previous = await replay()
  if (previous) return previous
  try {
    if (command.kind === 'record') checkExpense(command.input, now)
    else {
      checkDescription(command.reason)
      const original = await ledger.get(command.id)
      if (!original) throw new MutationError(404, 'Pengeluaran tidak ditemukan.')
      if (original.voidedAt !== null)
        throw new MutationError(409, 'Pengeluaran ini sudah dibatalkan. Periksa ulang riwayat.')
    }
    return { created: true, entry: await ledger.save(command) }
  } catch (error) {
    // Dua tab dapat mengirim kunci yang sama sebelum salah satu batch selesai.
    const concurrent = await replay()
    if (concurrent) return concurrent
    throw error
  }
}
