import type { MiddlewareHandler } from 'hono'
import { permissionsFor, type Permission } from '../../modules/identity/domain/permissions'
import type { HttpEnv } from './context'

// Metode dan jalur yang belum memiliki aturan tidak diteruskan ke handler.
type Rule = readonly [RegExp, Partial<Record<'GET' | 'POST' | 'PATCH' | 'DELETE', Permission>>]
const rules: readonly Rule[] = [
  [/^\/api\/session$/, { GET: 'session:manage' }],
  [/^\/api\/auth\/logout$/, { POST: 'session:manage' }],
  [/^\/api\/dashboard$/, { GET: 'dashboard:read' }],
  [/^\/api\/(products|promotions|media)$/, { GET: 'store:read', POST: 'store:write' }],
  [
    /^\/api\/(products|promotions)\/[^/]+$/,
    { GET: 'store:read', PATCH: 'store:write', DELETE: 'store:write' },
  ],
  [/^\/api\/media\/[^/]+$/, { GET: 'store:read', DELETE: 'store:write' }],
  [/^\/api\/(policies|settings)$/, { GET: 'store:read', PATCH: 'store:write' }],
  [/^\/api\/orders$/, { GET: 'orders:read', POST: 'orders:write' }],
  [/^\/api\/orders\/[^/]+$/, { GET: 'orders:read' }],
  [/^\/api\/orders\/[^/]+\/(confirm|transitions)$/, { POST: 'orders:write' }],
  [/^\/api\/orders\/[^/]+\/payments$/, { GET: 'payments:read', POST: 'payments:write' }],
  [/^\/api\/reports\/(balances|cashflow|sales|overview)$/, { GET: 'reports:read' }],
  [/^\/api\/expenses$/, { GET: 'expenses:read', POST: 'expenses:write' }],
  [/^\/api\/expenses\/[^/]+\/void$/, { POST: 'expenses:write' }],
]

export const authorize: MiddlewareHandler<HttpEnv> = async (c, next) => {
  const rule = rules.find(([pattern]) => pattern.test(c.req.path))
  if (!rule) return c.notFound()
  const method = c.req.method === 'HEAD' ? 'GET' : c.req.method
  const permission =
    method === 'GET' || method === 'POST' || method === 'PATCH' || method === 'DELETE'
      ? rule[1][method]
      : undefined
  if (!permission) return c.json({ error: 'Metode tidak tersedia.' }, 405)
  if (!permissionsFor(c.var.owner.role).includes(permission))
    return c.json({ error: 'Akses ditolak.' }, 403)
  await next()
}
