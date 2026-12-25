import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { orderRequest, requestKey } from '../../contracts/public'
import { storefront } from '../../modules/content/application/storefront'
import { submitOrder } from '../../modules/orders/application/submit'
import { OrderError } from '../../modules/orders/domain/types'
import type { HttpEnv } from './context'

export const publicApi = new Hono<HttpEnv>()

publicApi.get('/storefront', async (c) => {
  const { catalog, content } = c.var.services
  return c.json({
    ...(await storefront(catalog, content)),
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY || null,
  })
})

publicApi.get('/media/:id', async (c) => {
  const id = c.req.param('id')
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(id)) return c.notFound()
  const media = await c.var.services.media.read(id)
  if (!media) return c.notFound()
  return new Response(media.body as ReadableStream<Uint8Array>, {
    headers: {
      'Content-Type': media.contentType,
      'Cache-Control': 'public, max-age=60, must-revalidate',
    },
  })
})

publicApi.post(
  '/orders',
  bodyLimit({
    maxSize: 16 * 1024,
    onError: (c) => c.json({ error: 'Ukuran permintaan terlalu besar.' }, 413),
  }),
  async (c) => {
    const site = c.req.header('Sec-Fetch-Site')
    if (c.req.header('Origin') !== c.env.PUBLIC_ORIGIN || (site && site !== 'same-origin'))
      return c.json({ error: 'Asal permintaan tidak diizinkan.' }, 403)
    if (c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      return c.json({ error: 'Kirim permintaan dalam format JSON.' }, 415)
    }
    const ip = c.req.header('CF-Connecting-IP') || 'local'
    if (!(await c.env.ORDER_LIMITER.limit({ key: ip })).success) {
      return c.json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' }, 429)
    }
    const key = requestKey.safeParse(c.req.header('Idempotency-Key'))
    const payload = orderRequest.safeParse(await c.req.json<unknown>().catch(() => null))
    if (!key.success || !payload.success)
      return c.json({ error: 'Periksa kembali data pesanan.' }, 422)
    const { turnstileToken, ...order } = payload.data
    const { challenge, day, writer, catalog, fingerprint } = c.var.services
    if (!(await challenge(turnstileToken, c.req.raw)))
      return c.json({ error: 'Verifikasi gagal. Silakan ulangi.' }, 403)
    try {
      const mode = c.req.query('recover') === '1' ? 'recover' : 'submit'
      const result = await submitOrder(
        order,
        key.data,
        {
          todayWib: day.date,
          writer,
          catalog,
          fingerprint,
        },
        mode,
      )
      if (result.kind === 'keyConflict')
        return c.json(
          { code: result.kind, error: 'Kode pengiriman ini sudah dipakai untuk pesanan lain.' },
          409,
        )
      if (result.kind === 'catalogChanged')
        return c.json(
          { code: result.kind, error: 'Harga atau ketentuan berubah. Tinjau kembali pesananmu.' },
          409,
        )
      const summary =
        c.req.query('summary') === '1' ? await writer.summary(result.reference) : undefined
      return c.json({ reference: result.reference, summary }, result.kind === 'created' ? 201 : 200)
    } catch (err) {
      if (err instanceof OrderError) return c.json({ error: err.message }, 422)
      throw err
    }
  },
)
