import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { IdentityProvider } from '../application/owner'

// Alamat kunci hanya berasal dari konfigurasi penerbit di server.
let cache: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined

export function cloudflareAccess(issuer: string, audience: string): IdentityProvider {
  // Instance per permintaan. Hanya waktu dari token yang sudah diverifikasi.
  let authenticated: number | undefined
  return {
    authenticatedAt: () => authenticated,
    async subject(request) {
      authenticated = undefined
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
        if (!payload.iat || payload.iat > Date.now() / 1000 + 30) return null
        // iat adalah waktu penerbitan token dan bisa berasal dari sesi lama.
        const custom = payload.custom
        const authTime =
          payload.auth_time ??
          (custom && typeof custom === 'object' && 'auth_time' in custom
            ? custom.auth_time
            : undefined)
        if (
          typeof authTime === 'number' &&
          Number.isSafeInteger(authTime) &&
          authTime <= payload.iat + 30
        )
          authenticated = authTime
        return typeof payload.sub === 'string' && payload.sub ? payload.sub : null
      } catch {
        return null
      }
    },
  }
}
