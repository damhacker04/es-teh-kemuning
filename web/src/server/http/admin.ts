import { Hono } from 'hono'
import type { HttpEnv } from './context'
import { authorize } from './authorize'
import { guardWrite, logout, session } from './admin-security'
import { financeApi } from './finance'
import { reportsApi } from './reports'
import { expenseApi } from './expenses'
import { managementApi } from './management'
import { orderAdminApi } from './order-admin'
import { mediaApi } from './media'

export const adminApi = new Hono<HttpEnv>()
adminApi.use('*', authorize, guardWrite)
adminApi.post('/auth/logout', logout)
adminApi.get('/session', session)
adminApi.get('/dashboard', async (c) =>
  c.json(await c.var.services.queue.dashboard(c.var.services.day)),
)
adminApi.route('/', managementApi)
adminApi.route('/', orderAdminApi)
adminApi.route('/', reportsApi)
adminApi.route('/', expenseApi)
adminApi.route('/', financeApi)
adminApi.route('/', mediaApi)
