import { Hono } from 'hono'
import {
  archiveInput,
  entityId,
  policiesInput,
  productInput,
  productPatch,
  promotionInput,
  promotionPatch,
  settingsPatch,
} from '../../contracts/management'
import { archiveProduct, editProduct } from '../../modules/catalog/application/manage'
import {
  archivePromotion,
  editPromotion,
  editSettings,
} from '../../modules/content/application/manage'
import type { HttpEnv } from './context'

export const managementApi = new Hono<HttpEnv>()

managementApi.get('/products', async (c) => {
  const { management, catalog } = c.var.services
  const [menu, products] = await Promise.all([catalog.load(), management.products()])
  return c.json({ ...menu, products })
})
managementApi.get('/products/:id', async (c) =>
  c.json(await c.var.services.management.product(entityId.parse(c.req.param('id')))),
)
managementApi.post('/products', async (c) => {
  const value = productInput.parse(await c.req.json())
  return c.json(await c.var.services.management.saveProduct(c.var.owner.id, value), 201)
})
managementApi.patch('/products/:id', async (c) => {
  const { management } = c.var.services
  const patch = productPatch.parse(await c.req.json())
  return c.json(
    await editProduct(management, c.var.owner.id, entityId.parse(c.req.param('id')), patch),
  )
})
managementApi.delete('/products/:id', async (c) => {
  const { management } = c.var.services
  const { version } = archiveInput.parse(await c.req.json())
  return c.json(
    await archiveProduct(management, c.var.owner.id, entityId.parse(c.req.param('id')), version),
  )
})

managementApi.get('/promotions', async (c) =>
  c.json({ promotions: await c.var.services.content.promotions() }),
)
managementApi.get('/promotions/:id', async (c) =>
  c.json(await c.var.services.content.promotion(entityId.parse(c.req.param('id')))),
)
managementApi.post('/promotions', async (c) => {
  const value = promotionInput.parse(await c.req.json())
  return c.json(await c.var.services.content.savePromotion(c.var.owner.id, value), 201)
})
managementApi.patch('/promotions/:id', async (c) => {
  const { content } = c.var.services
  const patch = promotionPatch.parse(await c.req.json())
  return c.json(
    await editPromotion(content, c.var.owner.id, entityId.parse(c.req.param('id')), patch),
  )
})
managementApi.delete('/promotions/:id', async (c) => {
  const { content } = c.var.services
  const { version } = archiveInput.parse(await c.req.json())
  return c.json(
    await archivePromotion(content, c.var.owner.id, entityId.parse(c.req.param('id')), version),
  )
})

managementApi.get('/settings', async (c) => c.json(await c.var.services.content.settings()))
managementApi.patch('/settings', async (c) => {
  const value = settingsPatch.parse(await c.req.json())
  return c.json(await editSettings(c.var.services.content, c.var.owner.id, value))
})
managementApi.get('/policies', async (c) => c.json(await c.var.services.content.policies()))
managementApi.patch('/policies', async (c) => {
  const value = policiesInput.parse(await c.req.json())
  return c.json(await c.var.services.content.savePolicies(c.var.owner.id, value))
})
