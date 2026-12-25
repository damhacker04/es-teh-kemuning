import { Hono } from 'hono'
import { entityId } from '../../contracts/management'
import { requestKey } from '../../contracts/public'
import {
  confirmRequest,
  listOrders,
  manualOrder,
  transitionRequest,
} from '../../contracts/order-admin'
import {
  confirmOrder,
  requireOrder,
  transitionOrder,
} from '../../modules/orders/application/manage'
import { submitOrder } from '../../modules/orders/application/submit'
import { MutationError } from '../../shared/errors'
import type { HttpEnv } from './context'

export const orderAdminApi = new Hono<HttpEnv>()

orderAdminApi.get('/orders', async (c) => {
  const filter = listOrders.parse(c.req.query())
  return c.json(await c.var.services.queue.list(filter))
})

orderAdminApi.post('/orders', async (c) => {
  const key = requestKey.parse(c.req.header('Idempotency-Key'))
  const input = manualOrder.parse(await c.req.json())
  const { orderAdmin, catalog, day, fingerprint } = c.var.services
  const result = await submitOrder(input, key, {
    writer: orderAdmin.writerFor(c.var.owner.id),
    catalog,
    todayWib: day.date,
    fingerprint,
  })
  if (result.kind === 'catalogChanged')
    throw new MutationError(409, 'Harga atau ketentuan berubah. Periksa kembali pesanan.')
  if (result.kind === 'keyConflict')
    throw new MutationError(409, 'Kunci sudah digunakan untuk permintaan berbeda.')
  return c.json(await orderAdmin.created(result.reference), result.kind === 'created' ? 201 : 200)
})

orderAdminApi.get('/orders/:id', async (c) => {
  const id = entityId.parse(c.req.param('id'))
  return c.json(await requireOrder(c.var.services.orderAdmin, id))
})

orderAdminApi.post('/orders/:id/confirm', async (c) => {
  const id = entityId.parse(c.req.param('id'))
  const input = confirmRequest.parse(await c.req.json())
  const { orderAdmin, day } = c.var.services
  return c.json(await confirmOrder(orderAdmin, id, c.var.owner.id, input, day.date))
})

orderAdminApi.post('/orders/:id/transitions', async (c) => {
  const id = entityId.parse(c.req.param('id'))
  const input = transitionRequest.parse(await c.req.json())
  return c.json(await transitionOrder(c.var.services.orderAdmin, id, c.var.owner.id, input))
})
