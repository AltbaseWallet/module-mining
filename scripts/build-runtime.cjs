const path = require('node:path')
const fs = require('node:fs/promises')

// The wallet versions only the entry import URL. Node caches relative imports
// separately, so a runtime with external relative imports can retain adapters
// from the previously installed release until the wallet process exits.
// A single ESM entry keeps all module code inside that versioned cache entry.
;(async () => {
  const root = path.resolve(__dirname, '..')
  const { rolldown } = await import('rolldown')
  const bundle = await rolldown({
    input: path.join(root, 'dist/src/index.js'),
    external: id => id.startsWith('node:'),
    platform: 'node',
  })
  try {
    const { output } = await bundle.generate({ format: 'esm', sourcemap: false })
    if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('Mining runtime must be a single ESM chunk')
    const chunk = output[0]
    if (chunk.dynamicImports.length || chunk.imports.some(id => !id.startsWith('node:'))) {
      throw new Error('Mining runtime must not retain external module dependencies')
    }
    const target = path.join(root, 'dist/src/runtime-bundle.js')
    await fs.writeFile(target, chunk.code, 'utf8')
    await fs.copyFile(path.join(root, 'src/runtime/altbase-cpu-worker.cjs'),
      path.join(root, 'dist/src/altbase-cpu-worker.cjs'))
    console.log('Mining runtime bundled as one versioned ESM entry (Node built-ins only).')
  } finally { await bundle.close() }
})().catch(error => { console.error(error.message); process.exitCode = 1 })
