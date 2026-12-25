import type { ExpenseInput, ExpenseEntry } from '../domain/expense'

export interface ExpensePage {
  period: string
  page: number
  limit: number
  total: number
  rows: ExpenseEntry[]
}

export type ExpenseAction =
  { kind: 'record'; input: ExpenseInput } | { kind: 'void'; id: string; reason: string }
export type ExpenseCommand = { actorId: string; key: string } & ExpenseAction

export interface ExpenseLedger {
  findOperation(key: string): Promise<{
    actorId: string
    kind: ExpenseCommand['kind']
    entry: ExpenseEntry
  } | null>
  get(id: string): Promise<ExpenseEntry | null>
  save(command: ExpenseCommand): Promise<ExpenseEntry>
  list(period: string, page: number, limit: number): Promise<ExpensePage>
}
