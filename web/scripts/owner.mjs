import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const actions = ['provision', 'disable', 'revoke', 'reactivate', 'revoke-all']
const targets = ['local', 'staging', 'production']
const usage =
  'npm run owner -- <' + actions.join('|') + '> --target <' + targets.join('|') + '> [--apply]'

class OwnerInputError extends Error {}

// Wrangler menerima berkas SQL tanpa parameter terikat. Bentuk literal hanya dari
// digit heksadesimal UTF-8 supaya tanda petik atau titik koma tidak menjadi SQL.
function literal(value) {
  return `CAST(X'${Buffer.from(value, 'utf8').toString('hex')}' AS TEXT)`
}

export function ownerPlan(args, env) {
  const [action, option, target, flag] = args
  if (
    !actions.includes(action) ||
    option !== '--target' ||
    !targets.includes(target) ||
    !(args.length === 3 || (args.length === 4 && flag === '--apply'))
  ) {
    throw new OwnerInputError(usage)
  }

  const subject = env.OWNER_SUB
  if (action === 'revoke-all') {
    if (subject)
      throw new OwnerInputError('Kosongkan OWNER_SUB sebelum mencabut sesi seluruh pemilik.')
  } else if (
    !subject ||
    !/^[A-Za-z0-9_:-]{1,255}$/.test(subject) ||
    (target !== 'local' && subject === 'local-only')
  ) {
    throw new OwnerInputError('Isi OWNER_SUB dengan sub Cloudflare Access yang sudah diverifikasi.')
  }

  let sql
  if (action === 'provision') {
    const name = env.OWNER_DISPLAY_NAME?.trim()
    if (!name || name.length > 100 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) {
      throw new OwnerInputError('Isi OWNER_DISPLAY_NAME dengan nama tampilan 1–100 karakter.')
    }
    sql = `INSERT INTO admins (id,access_subject,display_name,role,active,revoked_before)
      VALUES (${literal(randomUUID())},${literal(subject)},${literal(name)},'owner',1,unixepoch());`
  } else {
    const all = action === 'revoke-all'
    const where = all ? '' : ' AND access_subject=' + literal(subject)
    const active = action === 'disable' ? ',active=0' : action === 'reactivate' ? ',active=1' : ''
    const state =
      action === 'disable' ? ' AND active=1' : action === 'reactivate' ? ' AND active=0' : ''
    // Ambil jam basis data saat mutasi, termasuk ketika mengaktifkan kembali
    // akun. Token yang diterbitkan selama penonaktifan harus tetap ditolak.
    sql = `UPDATE admins SET revoked_before=max(revoked_before,unixepoch())${active}
      WHERE role='owner'${where}${state};
      INSERT INTO write_guards(affected) VALUES (${all ? 'min(changes(),1)' : 'changes()'});`
  }
  return { action, target, apply: flag === '--apply', sql }
}

export function applyOwner(plan, env, spawn = spawnSync) {
  const { target, apply, sql } = plan
  if (!apply || !targets.includes(target)) throw new OwnerInputError(usage)
  const config = 'wrangler.' + target + '.jsonc'
  if (!existsSync(join(root, config)))
    throw new OwnerInputError('Konfigurasi target belum tersedia.')
  const childEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^OWNER_/i.test(key)))
  const directory = mkdtempSync(join(tmpdir(), 'd17-owner-'))
  const file = join(directory, 'mutation.sql')
  try {
    writeFileSync(file, sql, { flag: 'wx', mode: 0o600 })
    const result = spawn(
      process.execPath,
      [
        join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
        'd1',
        'execute',
        'DB',
        target === 'local' ? '--local' : '--remote',
        '--config',
        config,
        '--file',
        file,
        '--json',
        '--yes',
      ],
      {
        cwd: root,
        windowsHide: true,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...childEnv,
          WRANGLER_WRITE_LOGS: 'false',
          WRANGLER_SEND_METRICS: 'false',
          WRANGLER_HIDE_BANNER: 'true',
        },
      },
    )
    if (result.status !== 0) throw new Error('Wrangler gagal')
    const results = JSON.parse(result.stdout)
    if (!Array.isArray(results) || !results.length || !results.every((r) => r.success === true)) {
      throw new Error('Hasil D1 tidak lengkap')
    }
  } finally {
    if (existsSync(file)) unlinkSync(file)
    rmdirSync(directory)
  }
}

export function runOwner(args, env, apply = applyOwner) {
  try {
    const plan = ownerPlan(args, env)
    if (plan.apply) apply(plan, env)
    const outcome = plan.apply ? 'Perubahan diterapkan.' : 'Simulasi offline. Tidak ada perubahan.'
    const notice =
      !plan.apply && plan.target !== 'local'
        ? ' Saat diterapkan, impor D1 dapat menghentikan akses toko sejenak.'
        : ''
    return { ok: true, message: `${plan.target} / ${plan.action} — ${outcome}${notice}` }
  } catch (error) {
    // Jangan teruskan pesan Wrangler, SQL, stack, atau nilai environment ke terminal.
    const message =
      error instanceof OwnerInputError
        ? error.message
        : 'Perubahan belum terverifikasi. Periksa konfigurasi, hak akses D1, migrasi dan status akun sebelum mencoba lagi.'
    return { ok: false, message }
  }
}

if (import.meta.main) {
  const result = runOwner(process.argv.slice(2), process.env)
  if (result.ok) process.stdout.write(result.message + '\n')
  else {
    process.stderr.write(result.message + '\n')
    process.exitCode = 1
  }
}
