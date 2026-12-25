import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { URL } from 'node:url'
import { applyOwner, ownerPlan, runOwner } from '../scripts/owner.mjs'

const example = { OWNER_SUB: 'sub-fiktif-a', OWNER_DISPLAY_NAME: "Uji D'Ángelo" }
const other = { OWNER_SUB: 'sub-fiktif-b', OWNER_DISPLAY_NAME: 'Pemilik uji kedua' }
const args = (action) => [action, '--target', 'local', '--apply']

function memory(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const dir = new URL('../migrations/', import.meta.url)
  db.exec('PRAGMA foreign_keys=ON')
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  let epoch = 100
  db.function('unixepoch', () => epoch)
  const execute = (action, env = example) => db.exec(ownerPlan(args(action), env).sql)
  const owner = (env = example) =>
    db.prepare('SELECT * FROM admins WHERE access_subject=?').get(env.OWNER_SUB)
  return {
    db,
    execute,
    owner,
    setTime: (t) => {
      epoch = t
    },
  }
}

test('tanpa --apply, simulasi tetap offline bahkan untuk produksi', () => {
  let called = false
  for (const target of ['local', 'staging', 'production']) {
    const result = runOwner(['provision', '--target', target], example, () => {
      called = true
    })
    assert.equal(result.ok, true)
    assert.match(result.message, /Simulasi offline/)
    assert.ok(result.message.includes(target))
    assert.ok(!result.message.includes(example.OWNER_SUB))
    assert.ok(!result.message.includes(example.OWNER_DISPLAY_NAME))
  }
  assert.equal(called, false)
})

test('menolak target lain, argumen tambahan dan identitas tidak lengkap', () => {
  let called = false
  const invalid = [
    [['provision', '--apply'], example],
    [['provision', '--target', 'production', '--apply', '--local'], example],
    [['provision', '--target', '../../production', '--apply'], example],
    [['disable', '--target', 'staging', '--apply'], { OWNER_SUB: 'local-only' }],
    [args('provision'), { OWNER_SUB: 'sub' }],
    [args('provision'), { ...example, OWNER_DISPLAY_NAME: 'A\nB' }],
    [args('disable'), { OWNER_SUB: "x' OR 1=1 --" }],
    [args('reactivate'), {}],
    [args('revoke-all'), example],
    [args('hapus'), example],
  ]
  for (const [command, env] of invalid) {
    const result = runOwner(command, env, () => {
      called = true
    })
    assert.equal(result.ok, false)
    if (env.OWNER_SUB && env.OWNER_SUB !== 'sub') assert.ok(!result.message.includes(env.OWNER_SUB))
  }
  assert.equal(called, false)
})

test('provisi memisahkan identitas, menjaga nama UTF-8, dan tidak bisa menimpa pemilik', (t) => {
  const { execute, owner } = memory(t)
  execute('provision')
  const row = owner()
  assert.match(row.id, /^[0-9a-f-]{36}$/)
  assert.equal(row.display_name, example.OWNER_DISPLAY_NAME)
  assert.equal(row.role, 'owner')
  assert.equal(row.active, 1)
  assert.equal(row.revoked_before, 100)
  const literal = { ...other, OWNER_DISPLAY_NAME: "Uji'); DELETE FROM admins; --" }
  execute('provision', literal)
  assert.equal(owner(other).display_name, literal.OWNER_DISPLAY_NAME)
  assert.notEqual(owner(other).id, row.id)
  assert.throws(() => execute('provision', { ...example, OWNER_DISPLAY_NAME: 'Nama lain' }))
  assert.deepEqual(owner(), row)
})

test('pencabutan dan reaktivasi memajukan batas waktu tanpa memulihkan sesi lama', (t) => {
  const { db, execute, owner, setTime } = memory(t)
  execute('provision')
  const id = owner().id
  execute('provision', other)
  setTime(120)
  execute('revoke')
  assert.equal(owner().active, 1)
  assert.equal(owner().revoked_before, 120)
  assert.equal(owner(other).revoked_before, 100)
  setTime(130)
  execute('disable')
  assert.equal(owner().active, 0)
  assert.equal(owner().revoked_before, 130)
  assert.throws(() => execute('disable'), /WRITE_CONFLICT/)
  assert.throws(() => execute('provision'))
  setTime(160)
  execute('reactivate')
  assert.equal(owner().active, 1)
  assert.equal(owner().revoked_before, 160)
  assert.equal(owner().id, id)
  setTime(140)
  execute('revoke')
  assert.equal(owner().revoked_before, 160)
  assert.throws(() => execute('reactivate'), /WRITE_CONFLICT/)
  assert.throws(() => execute('revoke', { OWNER_SUB: 'tidak-ada' }), /WRITE_CONFLICT/)
  const events = db
    .prepare('SELECT event FROM admin_access_events WHERE admin_id=? ORDER BY id')
    .all(id)
  for (const name of ['provision', 'revoke', 'disable', 'reactivate']) {
    assert.ok(events.some((row) => row.event === name))
  }
})

test('pencabutan seluruh sesi tidak membuka akun nonaktif', (t) => {
  const { execute, owner, setTime } = memory(t)
  execute('provision')
  execute('provision', other)
  execute('disable')
  setTime(200)
  execute('revoke-all', {})
  assert.equal(owner().revoked_before, 200)
  assert.equal(owner().active, 0)
  assert.equal(owner(other).revoked_before, 200)
  assert.equal(owner(other).active, 1)
})

test('simulasi Wrangler tidak membawa identitas lewat argumen, log atau environment dan selalu membersihkan berkas', () => {
  for (const status of [0, 1]) {
    let file
    const plan = ownerPlan(args('provision'), example)
    const mock = (_node, argv, options) => {
      file = argv[argv.indexOf('--file') + 1]
      assert.equal(readFileSync(file, 'utf8'), plan.sql)
      assert.ok(argv.includes('--local') && !argv.includes('--remote'))
      assert.ok(argv.includes('wrangler.local.jsonc'))
      assert.equal(options.env.OWNER_SUB, undefined)
      assert.equal(options.env.OWNER_DISPLAY_NAME, undefined)
      assert.equal(options.env.WRANGLER_WRITE_LOGS, 'false')
      for (const v of [...Object.values(example), plan.sql]) assert.ok(!argv.join(' ').includes(v))
      return { status, stdout: '[{"success":true}]', stderr: example.OWNER_SUB }
    }
    const apply = () => applyOwner(plan, example, mock)
    if (status === 0) apply()
    else assert.throws(apply, /Wrangler gagal/)
    assert.ok(file)
    assert.equal(existsSync(file), false)
  }
  const failure = runOwner(args('disable'), example, () => {
    throw new Error(example.OWNER_SUB)
  })
  assert.equal(failure.ok, false)
  assert.ok(!failure.message.includes(example.OWNER_SUB))
})
