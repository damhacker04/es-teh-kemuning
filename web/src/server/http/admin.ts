import { Hono } from 'hono'
import { reportMonth, orderReference } from '../../contracts/admin'
import type { HttpEnv } from './context'

export const adminApi = new Hono<HttpEnv>()

adminApi.get('/session', (c) => c.json({ owner: c.var.owner }))
adminApi.get('/products', async (c) => c.json(await c.var.services.catalog.load()))
adminApi.get('/dashboard', async (c) =>
  c.json(await c.var.services.queue.dashboard(c.var.services.day)),
)
adminApi.get('/orders', async (c) => {
  const reference = orderReference.optional().safeParse(c.req.query('reference'))
  if (!reference.success) return c.json({ error: 'Format kode pesanan tidak valid.' }, 422)
  return c.json({ orders: await c.var.services.queue.recent(reference.data) })
})
adminApi.get('/reports/balances', async (c) => c.json(await c.var.services.payments.outstanding()))
adminApi.get('/reports/:report', async (c) => {
  const name = c.req.param('report')
  if (name !== 'sales' && name !== 'cashflow') return c.notFound()
  const month = reportMonth.safeParse(c.req.query('month') ?? c.var.services.day.date.slice(0, 7))
  if (!month.success) return c.json({ error: 'Pilih bulan dengan format YYYY-MM.' }, 422)
  const { monthWib, salesIdr, completedOrders, ...cash } = await c.var.services.reports.monthly(
    month.data,
  )
  return name === 'sales'
    ? c.json({ monthWib, salesIdr, completedOrders })
    : c.json({ monthWib, ...cash })
})
