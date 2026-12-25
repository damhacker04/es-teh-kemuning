import { assertChanged, audit } from '../../../server/infrastructure/writes'
import { reportRange } from '../../reports/domain/period'
import type { ExpenseCommand, ExpenseLedger, ExpensePage } from '../application/ports'
import type { ExpenseEntry } from '../domain/expense'

const columns = `SELECT id,category,amount_idr AS amountIdr,spent_at AS spentAt,note,
  voided_at AS voidedAt,void_reason AS voidReason`
const entries = columns + ' FROM operating_expenses'

export class D1Expenses implements ExpenseLedger {
  constructor(private readonly db: D1Database) {}

  async findOperation(key: string) {
    type Operation = ExpenseEntry & Pick<ExpenseCommand, 'actorId' | 'kind'>
    const row = await this.db
      .prepare(
        columns +
          `,
      CASE WHEN operation_key=?1 THEN 'record' ELSE 'void' END AS kind,
      CASE WHEN operation_key=?1 THEN actor_id ELSE void_actor_id END AS actorId
      FROM operating_expenses WHERE operation_key=?1 OR void_key=?1`,
      )
      .bind(key)
      .first<Operation>()
    if (!row) return null
    const { kind, actorId, ...entry } = row
    return { kind, actorId, entry }
  }

  get(id: string) {
    return this.db
      .prepare(entries + ' WHERE id=?')
      .bind(id)
      .first<ExpenseEntry>()
  }

  async save(command: ExpenseCommand) {
    const { actorId, key } = command
    const id = command.kind === 'record' ? crypto.randomUUID() : command.id
    const mutation =
      command.kind === 'record'
        ? this.db
            .prepare(
              `INSERT INTO operating_expenses
          (id,category,amount_idr,spent_at,note,operation_key,actor_id) VALUES (?,?,?,?,?,?,?)`,
            )
            .bind(
              id,
              command.input.category,
              command.input.amountIdr,
              command.input.spentAt,
              command.input.note,
              key,
              actorId,
            )
        : this.db
            .prepare(
              `UPDATE operating_expenses
          SET voided_at=unixepoch(),void_reason=?,void_key=?,void_actor_id=?
          WHERE id=? AND voided_at IS NULL`,
            )
            .bind(command.reason, key, actorId, id)
    const results = await this.db.batch([
      mutation,
      assertChanged(this.db),
      audit(this.db, actorId, 'expense.' + command.kind, 'expense', id),
      this.db.prepare(entries + ' WHERE id=?').bind(id),
    ])
    const saved = results[3]?.results[0] as ExpenseEntry | undefined
    if (!saved) throw new Error('Pengeluaran belum dapat dibaca.')
    return saved
  }

  async list(period: string, page: number, limit: number): Promise<ExpensePage> {
    const { start, end } = reportRange(period)
    const where = ' WHERE spent_at>=? AND spent_at<?'
    const [summary, details] = await this.db.batch([
      this.db.prepare('SELECT count(*) AS total FROM operating_expenses' + where).bind(start, end),
      this.db
        .prepare(entries + where + ' ORDER BY spent_at DESC,id DESC LIMIT ? OFFSET ?')
        .bind(start, end, limit, (page - 1) * limit),
    ])
    const total = (summary?.results[0] as { total: number } | undefined)?.total
    if (!details || typeof total !== 'number' || !Number.isSafeInteger(total))
      throw new Error('Daftar pengeluaran belum dapat dibaca.')
    return { period, page, limit, total, rows: details.results as ExpenseEntry[] }
  }
}
