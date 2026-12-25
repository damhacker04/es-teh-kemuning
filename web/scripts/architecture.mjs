// Baca semua impor statis, impor dinamis dan re-export tanpa menjalankan kode sumber.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const files = new Set(
  fs
    .readdirSync(root, { recursive: true })
    .filter((f) => /\.(ts|astro)$/.test(f))
    .map((f) => f.split(path.sep).join('/')),
)
const graph = new Map()
const errors = []
const pure = /^modules\/[^/]+\/domain\//
const useCase = /^modules\/[^/]+\/application\//
const browser = /^(ui|pages)\//
function check(file, target) {
  const shared = target.startsWith('shared/')
  if (pure.test(file)) return shared || pure.test(target)
  if (useCase.test(file)) return shared || pure.test(target) || useCase.test(target)
  if (file.startsWith('shared/')) return shared
  if (browser.test(file))
    return browser.test(target) || shared || pure.test(target) || target.startsWith('contracts/')
  if (file.startsWith('server/http/') && target.includes('/adapters/')) return false
  return !browser.test(target)
}

for (const file of files) {
  const source = fs.readFileSync(path.join(root, file), 'utf8')
  const dependencies = new Set()
  graph.set(file, dependencies)
  const refs = ts.preProcessFile(source, true, true).importedFiles.map((i) => i.fileName)
  if (file.endsWith('.astro')) {
    for (const match of source.matchAll(/<script\s+src=['"]([^'"]+)['"]/g)) refs.push(match[1])
  }
  for (const ref of refs) {
    if (!ref.startsWith('.')) {
      if (pure.test(file) || useCase.test(file) || file.startsWith('shared/'))
        errors.push(file + ' → ' + ref)
      continue
    }
    if (/\.(css|svg|jpg|webp)$/.test(ref)) continue
    const p = path.posix.normalize(path.posix.join(path.posix.dirname(file), ref))
    const target = [p, p + '.ts', p + '/index.ts'].find((t) => files.has(t))
    if (!target || !check(file, target)) {
      errors.push(file + ' → ' + ref)
      continue
    }
    dependencies.add(target)
  }
}
const seen = new Set()
function visit(node, trail = []) {
  if (trail.includes(node)) {
    errors.push([...trail, node].join(' → '))
    return
  }
  if (seen.has(node)) return
  seen.add(node)
  for (const dep of graph.get(node)) visit(dep, [...trail, node])
}
for (const node of files) visit(node)

// Entrypoint produksi tidak boleh menarik simulasi login, termasuk lewat impor transitif.
const reachable = new Set()
function checkDeployment(file) {
  if (reachable.has(file)) return
  reachable.add(file)
  if (file === 'server/local.ts' || file === 'server/http/local-login.ts')
    errors.push('Modul lokal di Worker produksi: ' + file)
  for (const dep of graph.get(file)) checkDeployment(dep)
}
checkDeployment('server/worker.ts')
if (errors.length) throw Error('Pelanggaran batas modul atau siklus impor\n' + errors.join('\n'))
console.log('Batas impor dan siklus terverifikasi untuk ' + files.size + ' berkas.')
