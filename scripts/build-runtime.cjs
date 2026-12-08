const path = require('node:path')
const fs = require('node:fs/promises')
const { execFileSync } = require('node:child_process')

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
    const kawpow = path.join(root, 'src/kawpow')
    const wasmAssets = path.join(root, 'dist/src/kawpow')
    await fs.mkdir(wasmAssets, { recursive: true })
    execFileSync('go', ['build', '-mod=readonly', '-trimpath', '-ldflags=-s -w', '-o', path.join(wasmAssets, 'kawpow.wasm'), '.'], {
      cwd: kawpow, stdio: 'inherit',
      env: { ...process.env, GOOS: 'js', GOARCH: 'wasm', CGO_ENABLED: '0', GOMAXPROCS: '1', GOFLAGS: '-p=1' },
    })
    const goRoot = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim()
    await fs.copyFile(path.join(goRoot, 'lib/wasm/wasm_exec.js'), path.join(wasmAssets, 'wasm-exec.cjs'))
    for (const file of ['COPYING', 'COPYING.LESSER', 'GO-LICENSE']) {
      await fs.copyFile(path.join(kawpow, file), path.join(wasmAssets, file))
    }
    console.log('Mining runtime bundled as one versioned ESM entry (Node built-ins only).')
  } finally { await bundle.close() }
})().catch(error => { console.error(error.message); process.exitCode = 1 })
