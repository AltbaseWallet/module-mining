'use strict'
const fs = require('node:fs'), path = require('node:path'), { createHash, randomUUID } = require('node:crypto')

function buildManifest(root = path.resolve(__dirname, '..')) {
  const files = []
  function visit(relative) {
    // Never include profiles, signing keys or wallet source in a module package.
    if (relative.split('/').some(part => part.startsWith('.') || /wallet[ _-]?secret/i.test(part))) {
      throw Error('Forbidden mining package path')
    }
    const filename = path.join(root, relative), stat = fs.lstatSync(filename)
    if (stat.isSymbolicLink()) throw Error('Mining package links are not supported')
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(filename).sort()) visit(relative + '/' + name)
    } else if (stat.isFile()) {
      const bytes = fs.readFileSync(filename)
      files.push({ path: relative, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
    } else throw Error('Unsupported mining package file')
  }
  const descriptor = JSON.parse(fs.readFileSync(path.join(root, 'module.json'), 'utf8'))
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  if (metadata.version !== descriptor.version) throw Error('Mining package and module versions differ')
  for (const relative of ['catalog', 'docs', 'dist/src', 'dist/frontend', 'module.json', 'package.json']) visit(relative)
  const manifest = { schemaVersion: 2, id: descriptor.id, version: descriptor.version,
    releaseEpoch: descriptor.releaseEpoch ?? 1, generatedAt: new Date().toISOString(),
    walletApi: descriptor.walletApi, files: files.sort((a, b) => a.path.localeCompare(b.path, 'en')) }
  const temporary = path.join(root, `package.manifest-${randomUUID()}.tmp`)
  try {
    fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o644 })
    fs.renameSync(temporary, path.join(root, 'package.manifest.json'))
  } finally { fs.rmSync(temporary, { force: true }) }
  return manifest
}

if (require.main === module) {
  try { const manifest = buildManifest(); console.log(`Mining ${manifest.version}: ${manifest.files.length} file hashes generated; no signing key required.`) }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
module.exports = { buildManifest }
