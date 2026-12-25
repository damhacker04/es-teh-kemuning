import { createApp } from './http/app'

// Entrypoint ini hanya untuk `wrangler dev --local` pada loopback.
export default createApp((env, url) => {
  if (
    env.PUBLIC_ORIGIN !== 'http://localhost:8787' ||
    env.ADMIN_ORIGIN !== 'http://127.0.0.1:8787' ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    return null
  return {
    identity: { subject: async () => 'local-only' },
    challenge: async () => true,
  }
})
