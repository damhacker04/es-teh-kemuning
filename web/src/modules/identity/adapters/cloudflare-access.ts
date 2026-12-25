import { createRemoteJWKSet, jwtVerify, type LocalJWKSet } from 'jose'
import type { IdentityProvider } from '../application/owner'

// Alamat kunci hanya berasal dari konfigurasi penerbit di server.
let cache: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined
const teamIssuer = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/

function teamKeys(issuer: string) {
  if (cache?.issuer !== issuer) {
    cache = { issuer, keys: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)) }
  }
  return cache.keys
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[!-~]+$/.test(value)
}

function seconds(value: unknown): value is number {
  // Batasi hingga akhir tahun 9999 agar stempel milidetik tidak lolos sebagai detik.
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 253402300799
  )
}

export function cloudflareAccess(
  issuer: string,
  audience: string,
  localKeys?: LocalJWKSet,
): IdentityProvider {
  return {
    async verify(request) {
      const token = request.headers.get('Cf-Access-Jwt-Assertion')
      if (!token || !identifier(audience) || typeof issuer !== 'string' || !teamIssuer.test(issuer))
        return null
      try {
        const { payload, protectedHeader } = await jwtVerify(token, localKeys ?? teamKeys(issuer), {
          issuer,
          audience,
          algorithms: ['RS256'],
          typ: 'JWT',
          requiredClaims: ['type', 'sub', 'exp', 'iat', 'nbf'],
        })
        // jose memeriksa kecocokan iss/aud, masa berlaku exp dan batas awal nbf.
        // Token organisasi dan token layanan tanpa identitas tidak mewakili pengelola.
        const { aud, sub, iat, nbf, exp } = payload
        if (
          !identifier(protectedHeader.kid) ||
          payload.type !== 'app' ||
          !identifier(sub) ||
          (Array.isArray(aud) && !aud.every(identifier)) ||
          !seconds(iat) ||
          !seconds(nbf) ||
          !seconds(exp) ||
          iat >= exp ||
          iat > Math.floor(Date.now() / 1000)
        )
          return null

        // iat adalah waktu penerbitan token dan bisa berasal dari sesi lama.
        const custom = payload.custom
        const authTime =
          payload.auth_time ??
          (custom && typeof custom === 'object' && 'auth_time' in custom
            ? custom.auth_time
            : undefined)
        return {
          subject: sub,
          issuedAt: iat,
          expiresAt: exp,
          authenticatedAt: seconds(authTime) && authTime <= iat + 30 ? authTime : undefined,
          // Variasi pengodean tanda tangan tidak mengubah identitas sesi.
          sessionKey: token.split('.', 2).join('.'),
        }
      } catch {
        return null
      }
    },
  }
}
