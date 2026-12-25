import { createApp } from './http/app'

let developmentKey: string | undefined

// Entrypoint ini hanya untuk `wrangler dev --local` pada loopback.
export default createApp((env, url) => {
  const port = url.port
  if (
    !['8787', '8788'].includes(port) ||
    env.PUBLIC_ORIGIN !== 'http://localhost:' + port ||
    env.ADMIN_ORIGIN !== 'http://127.0.0.1:' + port ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    return null
  return {
    csrfSecret: (developmentKey ??= crypto.randomUUID()),
    identity: {
      subject: async () => 'local-only',
      authenticatedAt: () => Math.floor(Date.now() / 1000),
    },
    challenge: async () => true,
  }
})
