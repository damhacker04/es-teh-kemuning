import { env } from 'cloudflare:workers'
import { applyD1Migrations, reset } from 'cloudflare:test'
import { expect, it } from 'vitest'
import { adminClient, publicOrigin } from './admin-client'

it('menaikkan versi D1 berisi data lama tanpa mengubah kode, nilai, riwayat atau saldo', async () => {
  await reset()
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, 2))
  const db = env.DB
  await db.batch([
    db.prepare(
      "INSERT INTO admins (id,access_subject,display_name,role) VALUES ('legacy','lama','Uji','owner')",
    ),
    db.prepare(`INSERT INTO orders(id,reference,idempotency_key,request_fingerprint,catalog_version,policy_version,purpose,delivery,needed_on)
      VALUES('lama','D17-LAMA23','kunci-awal','sidik-awal',1,1,'biasa','ambil','2099-01-01')`),
    db.prepare(`INSERT INTO order_items(id,order_id,variant_id,product_name,size,volume_ml,unit_price_idr,qty)
      VALUES('baris','lama','original-medium','Es Teh Original','medium',540,5000,2)`),
    db.prepare(
      "INSERT INTO order_events(id,order_id,version,status) VALUES('awal','lama',1,'requested')",
    ),
    db.prepare(
      "UPDATE orders SET version=2,status='confirmed',shipping_idr=0,final_amount_idr=10000 WHERE id='lama'",
    ),
    db.prepare(
      "INSERT INTO order_events(id,order_id,version,status,actor_id) VALUES('setuju','lama',2,'confirmed','legacy')",
    ),
    db.prepare(`INSERT INTO payments(id,order_id,type,amount_idr,merchant_reference,actor_id,paid_at)
      VALUES('lama','lama','deposit',5000,'UJI-LAMA','legacy',unixepoch())`),
  ])
  await applyD1Migrations(db, env.TEST_MIGRATIONS)
  const { get, send } = await adminClient()
  expect(await (await get('/api/orders/lama')).json()).toMatchObject({
    reference: 'D17-LAMA23',
    netPaidIdr: 5000,
    balanceIdr: 5000,
    items: [{ qty: 2, unitPriceIdr: 5000 }],
    history: [{ version: 2 }, { version: 1 }],
  })
  const res = await send('POST', '/api/orders/lama/payments', {
    type: 'settlement',
    merchantReference: 'UJI-LUNAS',
    version: 2,
    paidAt: Math.floor(Date.now() / 1000),
    merchantVerified: true,
    amountIdr: 5000,
  })
  expect(res.status).toBe(201)
  expect(await (await get('/api/orders/lama')).json()).toMatchObject({ balanceIdr: 0, version: 3 })
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([])
  expect(await db.prepare('PRAGMA quick_check').first('quick_check')).toBe('ok')
})

it('menolak penggantian riwayat, perubahan baris awal, dan mutasi waktu penyelesaian langsung', async () => {
  const { publicFetch } = await adminClient()
  const response = await publicFetch('/api/orders', {
    method: 'POST',
    headers: {
      Origin: publicOrigin,
      'Idempotency-Key': crypto.randomUUID(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      catalogVersion: 1,
      policyVersion: 1,
      items: [{ variantId: 'hijau-medium', qty: 1 }],
      purpose: 'biasa',
      delivery: 'ambil',
      neededOn: '2099-05-04',
      notes: '',
      turnstileToken: 'test',
    }),
  })
  expect(response.status).toBe(201)
  for (const sql of [
    'DELETE FROM order_events',
    "UPDATE order_events SET reason='perubahan'",
    'INSERT OR REPLACE INTO order_events SELECT * FROM order_events',
    'INSERT OR REPLACE INTO order_items SELECT * FROM order_items',
    "UPDATE order_items SET id='lain'",
    'UPDATE orders SET version=2,completed_at=unixepoch()',
  ])
    await expect(env.DB.prepare(sql).run()).rejects.toThrow(/IMMUTABLE|WRITE_CONFLICT/)
})
