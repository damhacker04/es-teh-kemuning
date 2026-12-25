import { cloudflareAccess } from '../modules/identity/adapters/cloudflare-access'
import { createApp } from './http/app'
import { turnstile } from './infrastructure/turnstile'
import { D1Owners } from '../modules/identity/adapters/d1-owners'
import { D1Library } from '../modules/catalog/adapters/d1-library'
import type { Bindings } from './infrastructure/bindings'

// Entrypoint deployment tidak pernah mengimpor identitas pengembangan.
const app = createApp((env, url) => {
  if (url.protocol !== 'https:' || url.hostname.endsWith('.invalid')) return null
  return {
    identity: cloudflareAccess(env.ACCESS_ISSUER, env.ACCESS_AUD),
    challenge: turnstile(env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SECRET_KEY : undefined),
  }
})
export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Bindings) {
    await Promise.all([new D1Library(env.DB, env.MEDIA).clean(), new D1Owners(env.DB).clean()])
  },
}
