import { Hono } from 'hono'
import { z } from 'zod'
import { addPhoto } from '../../modules/catalog/application/media'
import type { HttpEnv } from './context'

export const mediaApi = new Hono<HttpEnv>()
const list = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,96}$/)

mediaApi.get('/media', async (c) => {
  const { page, limit } = list.parse(c.req.query())
  return c.json(await c.var.services.library.list(page, limit))
})
mediaApi.get('/media/:id', async (c) => {
  const media = await c.var.services.library.preview(identifier.parse(c.req.param('id')))
  if (!media) return c.notFound()
  return new Response(media.body as ReadableStream<Uint8Array>, {
    headers: { 'Content-Type': media.httpMetadata?.contentType ?? 'application/octet-stream' },
  })
})
mediaApi.post('/media', async (c) => {
  const type = c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() ?? ''
  const { library, convertPhoto } = c.var.services
  const image = await addPhoto(
    library,
    convertPhoto,
    crypto.randomUUID(),
    c.var.owner.id,
    new Uint8Array(await c.req.arrayBuffer()),
    type,
  )
  return c.json(image, 201)
})
mediaApi.delete('/media/:id', async (c) => {
  z.strictObject({ version: z.literal(1) }).parse(await c.req.json())
  const id = identifier.parse(c.req.param('id'))
  await c.var.services.library.archive(id, c.var.owner.id)
  return c.json({ id, version: 2, archived: true })
})
