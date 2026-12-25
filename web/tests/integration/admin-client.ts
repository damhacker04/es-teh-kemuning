import { env } from 'cloudflare:workers'
import { createApp } from '../../src/server/http/app'
import type { Bindings } from '../../src/server/infrastructure/bindings'

export const adminOrigin = 'https://admin.example.com'
export const publicOrigin = 'https://store.example.com'

export async function adminClient() {
  const ownerId = crypto.randomUUID()
  await env.DB.prepare(
    "INSERT INTO admins(id,access_subject,display_name,role) VALUES (?,?,'Pemilik uji','owner')",
  )
    .bind(ownerId, ownerId)
    .run()
  const bindings: Bindings = {
    ASSETS: { fetch: async () => new Response('Halaman uji') },
    DB: env.DB,
    MEDIA: env.MEDIA,
    ADMIN_ORIGIN: adminOrigin,
    PUBLIC_ORIGIN: publicOrigin,
    ACCESS_AUD: '',
    ACCESS_ISSUER: '',
    TURNSTILE_SITE_KEY: '',
    CSRF_SECRET: crypto.randomUUID(),
    ORDER_LIMITER: { limit: async () => ({ success: true }) },
  }
  const app = createApp(() => ({
    identity: {
      verify: async (req) => ({
        subject: ownerId,
        issuedAt: Math.floor(Date.now() / 1000) - 1,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
        sessionKey: req.headers.get('Cf-Access-Jwt-Assertion') ?? 'mock-session',
        authenticatedAt: Math.floor(Date.now() / 1000),
      }),
    },
    challenge: async () => true,
  }))
  const raw = (path: string, init?: RequestInit) =>
    app.fetch(new Request(adminOrigin + path, init), bindings)
  const get = (path: string) => raw(path)
  const { csrfToken } = await (await get('/api/session')).json<{ csrfToken: string }>()
  const send = (method: string, path: string, payload: unknown, key?: string) =>
    raw(path, {
      method,
      headers: {
        Origin: adminOrigin,
        'X-CSRF-Token': csrfToken,
        'Content-Type': 'application/json',
        'Idempotency-Key': key ?? crypto.randomUUID(),
      },
      body: JSON.stringify(payload),
    })
  const publicFetch = (path: string, init?: RequestInit) =>
    app.fetch(new Request(publicOrigin + path, init), bindings)
  return { ownerId, get, send, raw, bindings, csrfToken, publicFetch }
}
