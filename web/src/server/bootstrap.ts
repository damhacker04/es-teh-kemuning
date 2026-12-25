import { D1Catalog } from '../modules/catalog/adapters/d1-catalog'
import { D1Library } from '../modules/catalog/adapters/d1-library'
import { sanitizePhoto } from '../modules/catalog/adapters/image'
import { D1Management } from '../modules/catalog/adapters/d1-management'
import { D1OrderAdmin } from '../modules/orders/adapters/d1-order-admin'
import { PublishedMedia } from '../modules/catalog/adapters/d1-media'
import { D1Content } from '../modules/content/adapters/d1-content'
import { D1Owners } from '../modules/identity/adapters/d1-owners'
import { D1Orders } from '../modules/orders/adapters/d1-orders'
import { D1Queue } from '../modules/orders/adapters/d1-queue'
import { D1Payments } from '../modules/payments/adapters/d1-payments'
import { D1Reports } from '../modules/reports/adapters/d1-reports'
import { D1Expenses } from '../modules/expenses/adapters/d1-expenses'
import { wibDay } from '../shared/wib'
import type { Bindings } from './infrastructure/bindings'
import type { BotCheck } from './infrastructure/turnstile'
import type { IdentityProvider } from '../modules/identity/application/owner'

// Hanya entrypoint loopback yang menyediakan alur masuk simulasi.
export interface LocalLogin {
  handle(request: Request): Promise<Response | null>
  clearCookie: string
}

export interface Security {
  local?: LocalLogin
  csrfSecret?: string
  identity: IdentityProvider
  challenge: BotCheck
}
async function fingerprint(value: string) {
  const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(data), (n) => n.toString(16).padStart(2, '0')).join('')
}
export function bootstrap(env: Bindings, security: Security, now = new Date()) {
  return {
    ...security,
    csrfSecret: security.csrfSecret ?? env.CSRF_SECRET,
    orderAdmin: new D1OrderAdmin(env.DB),
    management: new D1Management(env.DB),
    day: wibDay(now),
    fingerprint,
    catalog: new D1Catalog(env.DB),
    media: new PublishedMedia(env.DB, env.MEDIA),
    library: new D1Library(env.DB, env.MEDIA),
    convertPhoto: sanitizePhoto,
    content: new D1Content(env.DB),
    owners: new D1Owners(env.DB),
    writer: new D1Orders(env.DB),
    queue: new D1Queue(env.DB),
    payments: new D1Payments(env.DB),
    reports: new D1Reports(env.DB),
    expenses: new D1Expenses(env.DB),
  }
}
export type Services = ReturnType<typeof bootstrap>
