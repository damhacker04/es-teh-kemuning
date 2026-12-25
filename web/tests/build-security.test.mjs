import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'
import { relative, resolve, sep } from 'node:path'
import { parsers } from 'prettier/plugins/html'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(root, 'dist')
const entries = readdirSync(out, { recursive: true, withFileTypes: true })
const files = entries
  .filter((entry) => entry.isFile())
  .map((entry) => relative(out, resolve(entry.parentPath, entry.name)).split(sep).join('/'))
const read = (file) => readFileSync(resolve(out, file), 'utf8')
const html = files.filter((file) => file.endsWith('.html'))

test('hasil build hanya berisi halaman aplikasi, bundel dan aset publik yang terlacak', () => {
  const tracked = new Set(
    execFileSync('git', ['ls-files', '-z', '--', 'public/'], { cwd: root, encoding: 'utf8' }).split(
      '\0',
    ),
  )
  const pages = [
    'index.html',
    '404.html',
    'pesan/index.html',
    'ketentuan/index.html',
    'admin/index.html',
    ...[
      'ketentuan',
      'laporan',
      'media',
      'pembayaran',
      'pengaturan',
      'pesanan',
      'produk',
      'promo',
    ].map((section) => 'admin/' + section + '/index.html'),
  ]
  assert.deepEqual([...html].sort(), pages.sort())
  assert.ok(
    !entries.some((entry) => entry.isSymbolicLink()),
    'Build tidak boleh berisi tautan simbolik',
  )
  for (const file of files) {
    if (pages.includes(file) || /^_astro\/[a-zA-Z0-9._-]+\.(js|css)$/.test(file)) continue
    const asset = /^(?:brand|fonts)\/[a-zA-Z0-9_-]+\.(?:woff2|txt|jpg|svg|webp)$/.test(file)
    assert.ok(
      asset && tracked.has('public/' + file),
      'Tinjau berkas di luar daftar aset publik sebelum rilis',
    )
  }
})

// Baca elemen hasil kompilasi tanpa menjalankan skrip atau mengunduh sumbernya.
function* elements(node) {
  if (node.name) yield node
  for (const child of node.children ?? []) yield* elements(child)
}
const attribute = (node, key) => node.attrs.find((attr) => attr.name === key)?.value

test('halaman statis memuat modul lokal dan memisahkan tampilan admin dari pelanggan', async () => {
  for (const path of html) {
    const tree = await parsers.html.parse(read(path), { parser: 'html' })
    const nodes = [...elements(tree)]
    const scripts = nodes.filter((node) => node.name === 'script')
    assert.ok(scripts.length > 0, path)
    for (const script of scripts) {
      assert.equal(attribute(script, 'type'), 'module', path)
      const file = attribute(script, 'src')?.match(/^\/(_astro\/[\w.-]+\.js)$/)?.[1]
      assert.ok(
        file && files.includes(file) && script.children.length === 0,
        path + ' memerlukan modul lokal hasil build',
      )
      if (!path.startsWith('admin/')) assert.ok(!file.startsWith('_astro/Admin.'), path)
    }
    if (path.startsWith('admin/')) {
      const robots = nodes.find(
        (node) => node.name === 'meta' && attribute(node, 'name') === 'robots',
      )
      assert.ok(robots && attribute(robots, 'content') === 'noindex,nofollow', path)
    }
  }
})

test('artefak teks klien tidak memuat penanda backend, sesi lokal atau kunci privat', () => {
  // Periksa hanya hasil kompilasi. Isi berkas yang gagal tidak ditulis ke log CI.
  const internal =
    /\b(?:CSRF_SECRET|TURNSTILE_SECRET_KEY|ACCESS_ISSUER|ACCESS_AUD|CLOUDFLARE_API_TOKEN)\b|d17_local_|-----BEGIN [\w ]*PRIVATE KEY-----|\beyJ[\w-]{12,}\.[\w-]{12,}\.[\w-]{12,}\b|file:\/\/\/|\.dev\.vars\b/
  for (const path of files.filter((name) => /\.(?:js|css|html|svg|txt)$/.test(name))) {
    assert.ok(!internal.test(read(path)), 'Periksa pemisahan data pada ' + path)
  }
})
