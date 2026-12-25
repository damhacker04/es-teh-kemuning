import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ExpenseEntry, ExpensePage } from '../../src/contracts/expenses'
import { expenseCategories } from '../../src/modules/expenses/domain/expense'
import { adminClient, adminOrigin } from './admin-client'

const path = '/api/expenses'
const january = Date.parse('2025-01-01T00:00:00+07:00') / 1000
const input = { category: 'ingredients', amountIdr: 32000, spentAt: january, note: 'Teh dan gula' }
const cancellation = { reason: 'Nota sudah tercatat' }
const voidPath = (id: string) => path + '/' + id + '/void'

async function entry(response: Response, status = 201) {
  const value = await response.json<ExpenseEntry>()
  expect(response.status, JSON.stringify(value)).toBe(status)
  expect(value.id).toBeTruthy()
  return value
}

async function counts() {
  return env.DB.prepare(
    `SELECT
    (SELECT count(*) FROM operating_expenses) AS expenses,
    (SELECT count(*) FROM operating_expenses WHERE voided_at IS NOT NULL) AS cancelled,
    (SELECT count(*) FROM audit_log) AS audit`,
  ).first()
}

describe('Buku pengeluaran operasional', () => {
  it('memerlukan akun aktif, origin, token CSRF dan kunci operasi untuk menulis', async () => {
    const { get, send, raw, publicFetch, ownerId } = await adminClient()
    expect((await publicFetch(path + '?period=2025')).status).toBe(404)
    expect((await publicFetch(path, { method: 'POST' })).status).toBe(404)
    expect(
      (
        await raw(path, {
          method: 'POST',
          headers: { Origin: adminOrigin },
          body: JSON.stringify(input),
        })
      ).status,
    ).toBe(403)
    expect((await send('POST', path, input, 'tidak-valid')).status).toBe(422)
    expect((await send('DELETE', path, input)).status).toBe(405)
    expect((await get(voidPath('contoh'))).status).toBe(405)
    expect((await send('POST', voidPath('contoh'), cancellation)).status).toBe(404)
    await env.DB.prepare('UPDATE admins SET active=0 WHERE id=?').bind(ownerId).run()
    expect((await get(path + '?period=2025')).status).toBe(403)
    expect((await send('POST', path, input)).status).toBe(403)
    expect(await counts()).toEqual({ expenses: 0, cancelled: 0, audit: 0 })
  })

  it('menolak nilai pecahan, tanggal masa depan, keterangan kosong dan kolom palsu', async () => {
    const { send, get } = await adminClient()
    for (const invalid of [
      { category: 'refund' },
      { amountIdr: 0 },
      { amountIdr: -1 },
      { amountIdr: 0.1 },
      { amountIdr: Number.MAX_SAFE_INTEGER + 1 },
      { amountIdr: '5000' },
      { spentAt: 0 },
      { spentAt: 0.1 },
      { spentAt: Math.floor(Date.now() / 1000) + 3600 },
      { note: ' \t ' },
      { note: 'x'.repeat(241) },
      { note: 'x\0y' },
      { actorId: 'palsu' },
      { voidedAt: january },
    ])
      expect((await send('POST', path, { ...input, ...invalid })).status).toBe(422)
    for (const query of [
      '',
      '?period=2025-02-29',
      '?period=2025-13',
      '?period=2025&page=0',
      '?period=2025&limit=101',
      '?period=2025&lain=1',
    ])
      expect((await get(path + query)).status).toBe(422)
    expect(await counts()).toEqual({ expenses: 0, cancelled: 0, audit: 0 })
  })

  it('membatasi periode WIB, mengurutkan catatan dan memisahkan data audit dari respons', async () => {
    const { get, send } = await adminClient()
    const list = async (period: string, query = '') => {
      const response = await get(path + '?period=' + period + query)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toContain('no-store')
      return response.json<ExpensePage>()
    }
    const first = await entry(await send('POST', path, { ...input, note: '  Teh dan gula  ' }))
    expect(first).toEqual({ ...input, id: first.id, voidedAt: null, voidReason: null })
    const last = await entry(await send('POST', path, { ...input, spentAt: january + 86399 }))
    const prev = await entry(await send('POST', path, { ...input, spentAt: january - 1 }))
    const next = await entry(await send('POST', path, { ...input, spentAt: january + 86400 }))
    expect(await list('2025-01-01', '&limit=1')).toEqual({
      period: '2025-01-01',
      page: 1,
      limit: 1,
      total: 2,
      rows: [last],
    })
    expect(await list('2025-01-01', '&page=2&limit=1')).toMatchObject({ total: 2, rows: [first] })
    expect(await list('2025-01-01', '&page=3&limit=1')).toMatchObject({ total: 2, rows: [] })
    expect(await list('2024')).toMatchObject({ total: 1, rows: [prev] })
    expect(await list('2025-01')).toMatchObject({ total: 3, rows: [next, last, first] })
    expect(await list('2025-02')).toMatchObject({ total: 0, rows: [] })
  })

  it('mengulang kunci secara aman, termasuk dua permintaan bersamaan dan saat catatan telah batal', async () => {
    const { send, get, ownerId } = await adminClient()
    const other = await adminClient()
    const key = crypto.randomUUID()
    const responses = await Promise.all([
      send('POST', path, input, key),
      send('POST', path, input, key.toUpperCase()),
    ])
    const [replayed, created] = responses.sort((a, b) => a.status - b.status)
    const original = await entry(created!)
    expect(await entry(replayed!, 200)).toEqual(original)
    const cancel = voidPath(original.id)
    expect((await other.send('POST', path, input, key)).status).toBe(409)
    expect((await send('POST', path, { ...input, note: 'Teh' }, key)).status).toBe(409)
    expect((await send('POST', cancel, cancellation, key)).status).toBe(409)
    for (const reason of [' ', 'x'.repeat(241), 'x\0y'])
      expect((await send('POST', cancel, { reason })).status).toBe(422)
    const voidKey = crypto.randomUUID()
    const cancelled = await entry(await send('POST', cancel, cancellation, voidKey))
    expect(cancelled).toEqual({
      ...original,
      voidReason: cancellation.reason,
      voidedAt: expect.any(Number),
    })
    expect(await entry(await send('POST', cancel, cancellation, voidKey), 200)).toEqual(cancelled)
    expect(await entry(await send('POST', path, input, key), 200)).toEqual(cancelled)
    expect((await send('POST', path, input, voidKey)).status).toBe(409)
    expect((await send('POST', cancel, cancellation)).status).toBe(409)
    expect((await send('POST', cancel, { reason: 'berbeda' }, voidKey)).status).toBe(409)
    expect((await other.send('POST', cancel, cancellation, voidKey)).status).toBe(409)
    expect(await (await get(path + '?period=2025')).json()).toMatchObject({
      total: 1,
      rows: [cancelled],
    })
    expect(await counts()).toEqual({ expenses: 1, cancelled: 1, audit: 2 })
    const audit = await env.DB.prepare(
      "SELECT action FROM audit_log WHERE entity='expense' AND actor_id=? AND entity_id=? ORDER BY action",
    )
      .bind(ownerId, original.id)
      .all()
    expect(audit.results).toEqual([{ action: 'expense.record' }, { action: 'expense.void' }])
  })

  it('memulihkan pencatatan dan pembatalan saat audit gagal', async () => {
    const { send } = await adminClient()
    const first = await entry(await send('POST', path, input))
    await env.DB.prepare(
      `CREATE TRIGGER fail_expense_audit BEFORE INSERT ON audit_log
      BEGIN SELECT RAISE(ABORT,'ACTOR_REVOKED'); END`,
    ).run()
    expect((await send('POST', path, input)).status).toBe(403)
    expect((await send('POST', voidPath(first.id), cancellation)).status).toBe(403)
    expect(await counts()).toEqual({ expenses: 1, cancelled: 0, audit: 1 })
  })

  it('menjaga nominal asli, rekam pembatalan dan semua kunci dari UPDATE, DELETE dan REPLACE', async () => {
    const { send } = await adminClient()
    const first = await entry(await send('POST', path, input))
    const attempt = (sql: string) => env.DB.prepare(sql).bind(first.id).run()
    await expect(attempt('UPDATE operating_expenses SET amount_idr=1 WHERE id=?')).rejects.toThrow(
      'WRITE_CONFLICT',
    )
    await expect(attempt('DELETE FROM operating_expenses WHERE id=?')).rejects.toThrow(
      'EXPENSE_IMMUTABLE',
    )
    await expect(
      attempt(
        'INSERT OR REPLACE INTO operating_expenses SELECT * FROM operating_expenses WHERE id=?',
      ),
    ).rejects.toThrow('WRITE_CONFLICT')
    await entry(await send('POST', voidPath(first.id), cancellation))
    await expect(
      attempt("UPDATE operating_expenses SET void_reason='lain' WHERE id=?"),
    ).rejects.toThrow('WRITE_CONFLICT')
    expect(await counts()).toEqual({ expenses: 1, cancelled: 1, audit: 2 })
  })

  it('membatasi pengeluaran aktif hingga batas presisi rupiah per tahun WIB', async () => {
    const { send } = await adminClient()
    const first = await entry(
      await send('POST', path, { ...input, amountIdr: Number.MAX_SAFE_INTEGER }),
    )
    expect((await send('POST', path, { ...input, spentAt: january + 40 * 86400 })).status).toBe(422)
    await entry(await send('POST', path, { ...input, spentAt: january - 1 }))
    expect(await counts()).toEqual({ expenses: 2, cancelled: 0, audit: 2 })
    await entry(await send('POST', voidPath(first.id), cancellation))
    for (const category of Object.keys(expenseCategories))
      await entry(await send('POST', path, { ...input, category }))
  })
})
