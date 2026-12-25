import { cloudflareAccess } from '../modules/identity/adapters/cloudflare-access'
import { createApp } from './http/app'
import { turnstile } from './infrastructure/turnstile'

// Entrypoint deployment tidak pernah mengimpor identitas pengembangan.
export default createApp((env, url) => {
  if (url.protocol !== 'https:' || url.hostname.endsWith('.invalid')) return null
  return {
    identity: cloudflareAccess(env.ACCESS_ISSUER, env.ACCESS_AUD),
    challenge: turnstile(env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SECRET_KEY : undefined),
  }
})
