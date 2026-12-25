import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as permissions from '../../src/modules/identity/domain/permissions'
import type { Permission } from '../../src/modules/identity/domain/permissions'
import { adminApi } from '../../src/server/http/admin'
import { createApp } from '../../src/server/http/app'
import { authorize } from '../../src/server/http/authorize'
import type { HttpEnv } from '../../src/server/http/context'
import { adminClient, adminOrigin } from './admin-client'

afterEach(() => vi.restoreAllMocks())

// Kontrak terpisah dari aturan middleware. Rute baru perlu menyatakan izin
// di sini agar perubahan cakupan akses ikut ditinjau.
type Operation = readonly ['GET' | 'POST' | 'PATCH' | 'DELETE', string]
const policy: Record<Permission, Operation[]> = {
  'session:manage': [
    ['GET', '/session'],
    ['POST', '/auth/logout'],
  ],
  'dashboard:read': [['GET', '/dashboard']],
  'store:read': [
    ['GET', '/products'],
    ['GET', '/products/:id'],
    ['GET', '/promotions'],
    ['GET', '/promotions/:id'],
    ['GET', '/media'],
    ['GET', '/media/:id'],
    ['GET', '/settings'],
    ['GET', '/policies'],
  ],
  'store:write': [
    ['POST', '/products'],
    ['PATCH', '/products/:id'],
    ['DELETE', '/products/:id'],
    ['POST', '/promotions'],
    ['PATCH', '/promotions/:id'],
    ['DELETE', '/promotions/:id'],
    ['POST', '/media'],
    ['DELETE', '/media/:id'],
    ['PATCH', '/settings'],
    ['PATCH', '/policies'],
  ],
  'orders:read': [
    ['GET', '/orders'],
    ['GET', '/orders/catalog'],
    ['GET', '/orders/:id'],
  ],
  'orders:write': [
    ['POST', '/orders'],
    ['POST', '/orders/:id/confirm'],
    ['POST', '/orders/:id/transitions'],
  ],
  'payments:read': [['GET', '/orders/:id/payments']],
  'payments:write': [['POST', '/orders/:id/payments']],
  'reports:read': [
    ['GET', '/reports/balances'],
    ['GET', '/reports/overview'],
    ['GET', '/reports/cashflow'],
    ['GET', '/reports/sales'],
  ],
  'expenses:read': [['GET', '/expenses']],
  'expenses:write': [
    ['POST', '/expenses'],
    ['POST', '/expenses/:id/void'],
  ],
}

const grants = Object.keys(policy) as Permission[]
const operations = grants.flatMap((permission) =>
  policy[permission].map(([method, template]) => ({
    permission,
    method,
    template,
    path: '/api' + template.replace(':id', 'contoh'),
  })),
)

describe('Kontrak izin pengelola', () => {
  it('mencakup setiap operasi admin dan hanya memberikan izin kepada pemilik', async () => {
    const registered = adminApi.routes
      .filter(({ method }) => method !== 'ALL')
      .flatMap(({ method, path }) =>
        path === '/reports/:report'
          ? [method + ' /reports/cashflow', method + ' /reports/sales']
          : [method + ' ' + path],
      )
    expect(registered.sort()).toEqual(
      operations.map(({ method, template }) => method + ' ' + template).sort(),
    )
    const { get } = await adminClient()
    const session = await (await get('/api/session')).json<{ permissions: Permission[] }>()
    expect(session.permissions.slice().sort()).toEqual([...grants].sort())
    expect(permissions.permissionsFor('staff')).toEqual([])
    expect(permissions.permissionsFor('')).toEqual([])
  })

  it('memerlukan tepat izin yang ditetapkan untuk setiap metode, termasuk HEAD untuk pembacaan', async () => {
    // Isolasi middleware dari logika transaksi. Batasi izin hanya untuk
    // satu panggilan agar izin lintas modul tidak saling menggantikan.
    const grant = vi.spyOn(permissions, 'permissionsFor')
    const app = new Hono<HttpEnv>()
    app.use(
      '*',
      async (c, next) => {
        c.set('owner', { id: 'contoh', role: 'owner', displayName: 'Pemilik uji' })
        await next()
      },
      authorize,
    )
    app.all('*', (c) => c.body(null, 204))
    for (const { permission, method, path } of operations) {
      for (const verb of method === 'GET' ? ['GET', 'HEAD'] : [method]) {
        const label = verb + ' ' + path + ' → ' + permission
        grant.mockReturnValueOnce([permission])
        expect((await app.request(path, { method: verb })).status, label).toBe(204)
        grant.mockReturnValueOnce(grants.filter((value) => value !== permission))
        expect((await app.request(path, { method: verb })).status, label).toBe(403)
      }
    }
  })

  it('memerlukan CSRF untuk seluruh perubahan dan menghentikan semua operasi setelah keluar', async () => {
    const { raw, send } = await adminClient()
    for (const { method, path } of operations) {
      if (method === 'GET') continue
      const res = await raw(path, {
        method,
        headers: { Origin: adminOrigin, 'Content-Type': 'application/json' },
        body: '{}',
      })
      expect(res.status, method + ' ' + path).toBe(403)
    }
    expect((await send('POST', '/api/auth/logout', {})).status).toBe(200)
    for (const { method, path } of operations) {
      const res = method === 'GET' ? await raw(path) : await send(method, path, {})
      expect(res.status, method + ' ' + path).toBe(401)
      expect(res.headers.get('cache-control')).toContain('no-store')
    }
  })

  it('membatasi izin koreksi dan masa CSRF hingga akhir sesi serta meminta autentikasi terbaru', async () => {
    const { ownerId, bindings } = await adminClient()
    const now = Math.floor(Date.now() / 1000)
    const expiresAt = now + 120
    const proof: { authenticatedAt?: number } = {}
    const app = createApp(() => ({
      identity: {
        verify: async () => ({
          subject: ownerId,
          sessionKey: 'sesi-uji',
          issuedAt: now - 30,
          expiresAt,
          ...proof,
        }),
      },
      challenge: async () => true,
    }))
    const request = (path: string, init?: RequestInit) =>
      app.fetch(new Request(adminOrigin + path, init), bindings)
    const session = async () =>
      (await request('/api/session')).json<{
        csrfToken: string
        correctionUntil: number
        expiresAt: number
      }>()
    const first = await session()
    expect(first.correctionUntil).toBe(0)
    expect(first.expiresAt).toBe(expiresAt)
    expect((await request('/api/reports/overview')).status).toBe(200)
    const correction = await request('/api/orders/contoh/payments', {
      method: 'POST',
      headers: {
        Origin: adminOrigin,
        'X-CSRF-Token': first.csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type: 'adjustment' }),
    })
    expect(correction.status).toBe(403)
    expect(correction.headers.get('X-Admin-Reauth')).toBe('required')
    proof.authenticatedAt = now - 30
    expect((await session()).correctionUntil).toBe(expiresAt)
  })
})
