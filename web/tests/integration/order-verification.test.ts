import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../../src/server/worker'
import { adminClient, publicOrigin } from './admin-client'

// Masuk melalui Worker rilis dengan binding uji. Semua panggilan Siteverify
// diganti respons lokal dan tidak pernah menggunakan kunci atau akun asli.
const accepted = { success: true, hostname: 'store.example.com', action: 'order_submit' }
async function setup() {
  const { bindings } = await adminClient()
  bindings.TURNSTILE_SITE_KEY = 'widget-uji'
  bindings.TURNSTILE_SECRET_KEY = crypto.randomUUID()
  const verify = vi.fn(async (_url: string, _options: RequestInit) => Response.json(accepted))
  vi.stubGlobal('fetch', verify)
  const order = {
    items: [{ variantId: 'original-medium', qty: 1 }],
    purpose: 'biasa',
    delivery: 'ambil',
    neededOn: '2099-05-14',
    notes: 'catatan uji lokal',
    catalogVersion: 1,
    policyVersion: 1,
    turnstileToken: 'tanda-uji',
  }
  const key = crypto.randomUUID()
  function send(site?: string, token = order.turnstileToken) {
    const headers = new Headers({
      'Content-Type': 'application/json',
      Origin: publicOrigin,
      'Idempotency-Key': key,
    })
    if (site) headers.set('Sec-Fetch-Site', site)
    return worker.fetch(
      new Request(publicOrigin + '/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...order, turnstileToken: token }),
      }),
      bindings,
    )
  }
  const count = () => env.DB.prepare('SELECT count(*) AS n FROM orders').first('n')
  return { send, verify, bindings, count }
}

afterEach(() => vi.unstubAllGlobals())

describe('Verifikasi penyimpanan pesanan', () => {
  it('memeriksa nama host dan tujuan widget sebelum menulis satu kali per operasi', async () => {
    const { send, verify, bindings, count } = await setup()
    const saved = await send('same-origin')
    expect(saved.status).toBe(201)
    const data = await saved.json<{ reference: string }>()
    expect(Object.keys(data)).toEqual(['reference'])
    expect(data.reference).toMatch(/^D17-[A-Z0-9]{6}$/)
    expect(verify).toHaveBeenCalledTimes(1)
    const [url, options] = verify.mock.calls[0]!
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify')
    expect(options.method).toBe('POST')
    expect(options.redirect).toBe('error')
    const fields = options.body as URLSearchParams
    expect([...fields.keys()].sort()).toEqual(['response', 'secret'])
    expect(fields.get('secret') === bindings.TURNSTILE_SECRET_KEY).toBe(true)
    expect(fields.get('response')).toBe('tanda-uji')
    const retry = await send(undefined, 'tanda-uji-baru')
    expect(retry.status).toBe(200)
    expect(await retry.json()).toEqual(data)
    expect(verify).toHaveBeenCalledTimes(2)
    expect(await count()).toBe(1)
  })
  it('mewajibkan hasil positif untuk host toko dan tindakan penyimpanan', async () => {
    const { send, verify, count } = await setup()
    for (const result of [
      { success: false, 'error-codes': ['timeout-or-duplicate'] },
      { success: true, hostname: accepted.hostname },
      { ...accepted, action: 'other_form' },
      { ...accepted, hostname: 'other.example.com' },
      null,
    ]) {
      verify.mockResolvedValueOnce(Response.json(result))
      const response = await send()
      expect(response.status).toBe(403)
      expect(response.headers.get('cache-control')).toContain('no-store')
      expect(await response.json()).toEqual({ error: 'Verifikasi gagal. Silakan ulangi.' })
    }
    expect(await count()).toBe(0)
  })
  it('konfigurasi tidak lengkap, metadata situs berbeda atau token kosong berhenti sebelum Siteverify', async () => {
    const { send, verify, bindings, count } = await setup()
    expect((await send('cross-site')).status).toBe(403)
    expect((await send(undefined, '')).status).toBe(403)
    bindings.TURNSTILE_SITE_KEY = ''
    expect((await send()).status).toBe(403)
    bindings.TURNSTILE_SITE_KEY = 'widget-uji'
    bindings.TURNSTILE_SECRET_KEY = undefined
    expect((await send()).status).toBe(403)
    expect(verify).not.toHaveBeenCalled()
    expect(await count()).toBe(0)
  })
  it('gangguan penyedia dan pembatas permintaan tidak mengubah data serta tidak memaparkan detail internal', async () => {
    const { send, verify, bindings, count } = await setup()
    verify
      .mockRejectedValueOnce(new Error('gangguan jaringan uji'))
      .mockResolvedValueOnce(new Response('gangguan hulu', { status: 503 }))
      .mockResolvedValueOnce(new Response('respons belum lengkap'))
    for (let i = 0; i < 4; i++) {
      if (i === 3)
        bindings.ORDER_LIMITER = {
          limit: async () => {
            throw new Error('gangguan layanan internal')
          },
        }
      const response = await send()
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'Layanan belum tersedia. Coba lagi nanti.' })
      expect(response.headers.get('cache-control')).toContain('no-store')
    }
    expect(verify).toHaveBeenCalledTimes(3)
    expect(await count()).toBe(0)
  })
})
