import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { describe, expect, it } from 'vitest'
import { cloudflareAccess } from '../../src/modules/identity/adapters/cloudflare-access'

// Kunci sekali pakai. Pengujian memakai JWKS publik lokal tanpa menghubungi Access.
const { publicKey, privateKey } = await generateKeyPair('RS256')
const kid = crypto.randomUUID()
const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid }] })
const issuer = 'https://toko-uji.cloudflareaccess.com'
const audience = 'a'.repeat(64)
const subject = crypto.randomUUID()
const now = Math.floor(Date.now() / 1000)
const iat = now - 60
const exp = now + 600
const claims = { iss: issuer, aud: [audience], sub: subject, type: 'app', nbf: iat, iat, exp }

function request(token?: string) {
  return new Request('https://admin.example.invalid/', {
    headers: token ? { 'Cf-Access-Jwt-Assertion': token } : {},
  })
}

async function signed(patch: Record<string, unknown> = {}, key = privateKey, keyId = kid) {
  const token = await new SignJWT({ ...claims, ...patch })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: keyId })
    .sign(key)
  return request(token)
}

describe('Verifikasi identitas pengelola di Cloudflare Access', () => {
  it('membedakan waktu autentikasi, penerbitan dan kedaluwarsa dalam detik', async () => {
    const access = cloudflareAccess(issuer, audience, keys)
    const login = iat - 3600
    for (const patch of [{ auth_time: login }, { custom: { auth_time: login } }]) {
      const req = await signed({ aud: ['aplikasi-lain', audience], ...patch })
      expect(await access.verify(req)).toMatchObject({
        subject,
        issuedAt: iat,
        expiresAt: exp,
        authenticatedAt: login,
      })
    }
    for (const auth_time of [undefined, '0', -1, iat + 31, iat - 0.5]) {
      const proof = await access.verify(await signed({ auth_time }))
      expect(proof?.subject).toBe(subject)
      expect(proof?.authenticatedAt).toBeUndefined()
    }
  })

  it('menolak penerbit di luar domain tim dan konfigurasi audiens kosong', async () => {
    for (const iss of [
      'http://toko-uji.cloudflareaccess.com',
      'https://toko-uji.cloudflareaccess.com.example.invalid',
      'https://toko-uji.cloudflareaccess.com/path',
      'https://a.b.cloudflareaccess.com',
    ]) {
      const access = cloudflareAccess(iss, audience, keys)
      expect(await access.verify(await signed({ iss }))).toBeNull()
    }
    const noTag = cloudflareAccess(issuer, '', keys)
    expect(await noTag.verify(await signed({ aud: [''] }))).toBeNull()
  })

  it('menolak token hilang, rusak, atau ditandatangani kunci lain', async () => {
    const access = cloudflareAccess(issuer, audience, keys)
    const other = await generateKeyPair('RS256')
    for (const req of [
      request(),
      request('malformed'),
      await signed({}, other.privateKey),
      await signed({}, privateKey, crypto.randomUUID()),
    ]) {
      expect(await access.verify(req)).toBeNull()
    }
  })

  it.each([
    { iss: 'https://tim-lain.cloudflareaccess.com' },
    { aud: ['aplikasi-lain'] },
    { aud: [audience, 1] },
    { type: 'org' },
    { type: undefined },
    { sub: '', common_name: 'service.access' },
    { sub: '  ' },
    { sub: 123 },
    { sub: undefined },
    { iat: undefined },
    { iat: now + 120 },
    { iat: iat + 0.5 },
    { iat: now + 10, exp: now + 5 },
    { nbf: undefined },
    { nbf: now + 120 },
    { nbf: iat + 0.5 },
    { exp: undefined },
    { exp: now - 1 },
    { exp: exp + 0.5 },
    { exp: exp * 1000 },
  ])('menolak klaim %j setelah verifikasi yang berhasil', async (patch) => {
    const access = cloudflareAccess(issuer, audience, keys)
    expect((await access.verify(await signed({ auth_time: iat })))?.subject).toBe(subject)
    expect(await access.verify(await signed(patch))).toBeNull()
  })
})
