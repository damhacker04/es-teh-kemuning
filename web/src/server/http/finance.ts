import { Hono } from 'hono'
import {
  balanceQuery,
  financeId,
  financePage,
  monthlyQuery,
  paymentRequest,
} from '../../contracts/finance'
import { requestKey } from '../../contracts/public'
import { recordPayment } from '../../modules/payments/application/record'
import type { HttpEnv } from './context'

export const financeApi = new Hono<HttpEnv>()

financeApi.get('/orders/:id/payments', async (c) => {
  const id = financeId.parse(c.req.param('id'))
  const { page, limit } = financePage.parse(c.req.query())
  const { payments, day } = c.var.services
  return c.json(await payments.history(id, page, limit, day.date.slice(0, 7)))
})

financeApi.post('/orders/:id/payments', async (c) => {
  const operation = {
    actorId: c.var.owner.id,
    orderId: financeId.parse(c.req.param('id')),
    key: requestKey.parse(c.req.header('Idempotency-Key')).toLowerCase(),
    input: paymentRequest.parse(await c.req.json<unknown>()),
  }
  const { created, payment } = await recordPayment(
    c.var.services.payments,
    operation,
    Math.floor(Date.now() / 1000),
  )
  return c.json(payment, created ? 201 : 200)
})

financeApi.get('/reports/balances', async (c) => {
  const { page, limit, kind } = balanceQuery.parse(c.req.query())
  return c.json(await c.var.services.reports.balances(page, limit, kind))
})

financeApi.get('/reports/:report', async (c) => {
  const report = c.req.param('report')
  if (report !== 'sales' && report !== 'cashflow') return c.notFound()
  const { month, page, limit } = monthlyQuery.parse(c.req.query())
  const { reports, day } = c.var.services
  return c.json(await reports[report](month ?? day.date.slice(0, 7), page, limit))
})
