import { Hono, type Context } from 'hono'
import { expenseQuery, expenseRequest, voidRequest } from '../../contracts/expenses'
import { financeId } from '../../contracts/finance'
import { requestKey } from '../../contracts/public'
import type { ExpenseAction } from '../../modules/expenses/application/ports'
import { recordExpense } from '../../modules/expenses/application/record'
import type { HttpEnv } from './context'

export const expenseApi = new Hono<HttpEnv>()

expenseApi.get('/expenses', async (c) => {
  const { period, page, limit } = expenseQuery.parse(c.req.query())
  return c.json(await c.var.services.expenses.list(period, page, limit))
})

async function save(c: Context<HttpEnv>, action: ExpenseAction) {
  const { entry, created } = await recordExpense(
    c.var.services.expenses,
    {
      actorId: c.var.owner.id,
      key: requestKey.parse(c.req.header('Idempotency-Key')).toLowerCase(),
      ...action,
    },
    Math.floor(Date.now() / 1000),
  )
  return c.json(entry, created ? 201 : 200)
}

expenseApi.post('/expenses', async (c) => {
  const input = expenseRequest.parse(await c.req.json<unknown>())
  return save(c, { kind: 'record', input })
})

expenseApi.post('/expenses/:id/void', async (c) => {
  const id = financeId.parse(c.req.param('id'))
  const { reason } = voidRequest.parse(await c.req.json<unknown>())
  return save(c, { kind: 'void', id, reason })
})
