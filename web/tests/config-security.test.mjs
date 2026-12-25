import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { URL } from 'node:url'
import ts from 'typescript'

// Baca JSONC yang dilacak Git tanpa memuat variabel mesin atau konfigurasi privat.
function template(file) {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const { config, error } = ts.parseConfigFileTextToJson(file, source)
  assert.ok(!error, file + ' harus berupa JSONC yang valid')
  return config
}

const deploy = template('wrangler.jsonc')
const local = template('wrangler.local.jsonc')

test('Worker rilis dan simulasi login lokal memakai pintu masuk dan host terpisah', () => {
  // scripts/architecture.mjs memeriksa impor transitif dari entrypoint produksi.
  assert.equal(deploy.main, 'src/server/worker.ts')
  assert.equal(local.main, 'src/server/local.ts')
  assert.notEqual(deploy.name, local.name)
  assert.equal(local.dev.ip, '127.0.0.1')
  assert.equal(local.dev.port, 8787)
  assert.ok(local.vars.PUBLIC_ORIGIN === 'http://localhost:8787')
  assert.ok(local.vars.ADMIN_ORIGIN === 'http://127.0.0.1:8787')
  assert.ok(deploy.vars.PUBLIC_ORIGIN === 'https://store.example.invalid')
  assert.ok(deploy.vars.ADMIN_ORIGIN === 'https://admin.example.invalid')
})

for (const [name, config] of [
  ['rilis', deploy],
  ['lokal', local],
]) {
  test('Worker ' + name + ' memeriksa permintaan sebelum aset dan menutup URL pratinjau', () => {
    assert.equal(config.workers_dev, false)
    assert.equal(config.preview_urls, false)
    assert.equal(config.assets.binding, 'ASSETS')
    assert.equal(config.assets.directory, './dist')
    assert.equal(config.assets.run_worker_first, true)
    assert.equal(config.assets.html_handling, 'none')
  })

  test(
    'templat ' + name + ' hanya berisi variabel publik contoh tanpa rute atau akun aktif',
    () => {
      for (const key of ['route', 'routes', 'account_id', 'env']) {
        assert.ok(!(key in config), key + ' hanya boleh ada di konfigurasi privat')
      }
      // Jangan cetak isi variabel dalam keluaran CI jika kontrak berubah.
      assert.deepEqual(Object.keys(config.vars).sort(), [
        'ACCESS_AUD',
        'ACCESS_ISSUER',
        'ADMIN_ORIGIN',
        'PUBLIC_ORIGIN',
        'TURNSTILE_SITE_KEY',
      ])
      for (const key of ['ACCESS_AUD', 'ACCESS_ISSUER', 'TURNSTILE_SITE_KEY']) {
        assert.ok(config.vars[key] === '', key + ' harus kosong di templat')
      }
    },
  )
}

test('D1, bucket media dan batas pesanan terpisah untuk rilis dan simulasi', () => {
  for (const [config, id, dbName, bucketName, namespace, limit] of [
    [
      deploy,
      '00000000-0000-0000-0000-000000000000',
      'dapoer-ibu17',
      'dapoer-ibu17-private',
      '1001',
      10,
    ],
    [
      local,
      '00000000-0000-0000-0000-000000000001',
      'dapoer-ibu17-local',
      'dapoer-ibu17-local',
      '1002',
      30,
    ],
  ]) {
    assert.equal(config.d1_databases.length, 1)
    assert.equal(config.r2_buckets.length, 1)
    assert.equal(config.ratelimits.length, 1)
    const [database] = config.d1_databases
    const [bucket] = config.r2_buckets
    const [limiter] = config.ratelimits
    assert.equal(database.binding, 'DB')
    assert.equal(bucket.binding, 'MEDIA')
    assert.notEqual(database.remote, true)
    assert.notEqual(bucket.remote, true)
    assert.equal(limiter.name, 'ORDER_LIMITER')
    assert.ok(!('preview_database_id' in database))
    assert.ok(!('preview_bucket_name' in bucket))
    assert.ok(database.database_id === id)
    assert.ok(database.database_name === dbName)
    assert.ok(bucket.bucket_name === bucketName)
    assert.ok(limiter.namespace_id === namespace)
    assert.deepEqual(limiter.simple, { limit, period: 60 })
  }
})
