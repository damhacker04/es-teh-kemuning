import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { IdentityProvider } from '../application/owner'

// Alamat kunci hanya berasal dari konfigurasi penerbit di server.
let cache: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined

export function cloudflareAccess(issuer: string, audience: string): IdentityProvider {
  return {
    async subject(request) {
      const token = request.headers.get('Cf-Access-Jwt-Assertion')
      if (!token || !audience || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer))
        return null
      if (cache?.issuer !== issuer) {
        cache = { issuer, keys: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)) }
      }
      try {
        const { payload } = await jwtVerify(token, cache.keys, {
          issuer,
          audience,
          algorithms: ['RS256'],
          requiredClaims: ['sub', 'exp', 'iat'],
        })
        return typeof payload.sub === 'string' && payload.sub ? payload.sub : null
      } catch {
        return null
      }
    },
  }
}
