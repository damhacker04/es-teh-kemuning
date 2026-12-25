import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
const paths = git('ls-files', '-z').split('\0').filter(Boolean)

test('Berkas lokal, rahasia dan cadangan tetap di luar Git', () => {
  const restricted = [
    /^docs\/internal\//i,
    /(^|\/)(\.secrets|\.cloudflared|\.wrangler)\//i,
    /(^|\/)(\.npmrc|\.netrc|id_rsa|id_ed25519)$/i,
    /(^|\/)(\.env|\.dev\.vars)(?!\.example$)(\.|$)/i,
    /(^|\/)wrangler\.(production|staging|deployed)\.jsonc$/i,
    /\.(pem|key|p12|pfx|db|sqlite[^/]*|dump|sql\.gz|sql\.bak|har)$/i,
  ]
  assert.deepEqual(paths.filter(file => restricted.some(re => re.test(file))), [])
})

test('Git mengabaikan berkas privat di mesin pengembang', () => {
  const fixtures = [
    'docs/internal/brief.md', 'web/.env.local', 'web/.dev.vars',
    'web/wrangler.production.jsonc', 'web/.wrangler/state/data.sqlite',
  ]
  const ignored = git('check-ignore', '--no-index', '--', ...fixtures).trim().split(/\r?\n/)
  assert.deepEqual(ignored, fixtures)
})

test('Dokumentasi publik tidak berisi tautan berkas desain internal', () => {
  const docs = paths.filter(file => file.endsWith('.md'))
  const hasDesignLink = file => {
    const body = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    return /figma\.com\/(?:design|file|proto|board)\//i.test(body)
  }
  assert.deepEqual(docs.filter(hasDesignLink), [])
})
