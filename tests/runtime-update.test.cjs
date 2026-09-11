const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const test = require('node:test')

const fixtureJob = () => ({
  schemaVersion: 1, id: 'hot-update-three', name: 'Three-worker fixture', coinId: 'nonsense', network: 'mainnet',
  algorithm: 'nonsensehash-fishhashplus-1.0.0', payoutAddress: 'nonsense:' + 'q'.repeat(61), workerName: 'fixture',
  miner: { id: 'nonsenseminer', version: '2.3.0', adapterVersion: '1.0.0' }, profile: 'balanced', moduleConfigFile: 'nnn.job.json',
  pools: [{ id: 'fixture', name: 'Fixture', url: 'grpc://127.0.0.1:39110', usernameTemplate: '{wallet}', priority: 0 }],
  devices: { mode: 'cpu', ids: ['cpu:0'], cpuThreads: 3, intensity: 'auto' }, api: { enabled: false, host: '127.0.0.1', port: 5000 }, options: {},
  runtime: { reconnectAttempts: 5, connectionTimeoutSeconds: 15, statisticsIntervalSeconds: 10, restartAfterCrash: true, restartDelaySeconds: 15,
    startWithWallet: false, keepRunningAfterWalletClose: false, pauseOnBattery: true, pauseForFullscreen: false, idleOnly: false, idleDelayMinutes: 10 },
})

test('a warm module update replaces cached adapters and preserves the public runtime API', async () => {
  const root = path.resolve(__dirname, '..')
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'mining-hot-update-'))
  try {
    await fs.writeFile(path.join(temp, 'package.json'), '{"type":"module"}')
    await fs.cp(path.join(root, 'dist/src'), path.join(temp, 'src'), { recursive: true })
    const adapterPath = path.join(temp, 'src/adapters/nonsense.js')
    const freshAdapter = await fs.readFile(adapterPath, 'utf8')
    const marker = 'compile: ({ job, platform }) => {'
    assert(freshAdapter.includes(marker))
    await fs.writeFile(adapterPath, freshAdapter.replace(marker, marker + '\nif (job.devices.cpuThreads !== 1) throw new Error("Legacy one-worker limit");'))
    const entry = pathToFileURL(path.join(temp, 'src/index.js')).href
    const old = await import(entry + '?v=0.1.9-fixture')
    const job = fixtureJob()
    assert.throws(() => old.compileMiningJob(job, old.nonsenseAdapter, 'linux-x64'), /Legacy one-worker limit/)
    await fs.writeFile(adapterPath, freshAdapter)
    // This is the old wallet's exact cache behavior: versioning the root ESM
    // import does not refresh a relative dependency already loaded by Node.
    const stale = await import(entry + '?v=0.1.11-fixture')
    assert.throws(() => stale.compileMiningJob(job, stale.nonsenseAdapter, 'linux-x64'), /Legacy one-worker limit/)
    const bundlePath = path.join(temp, 'src/runtime-bundle.js')
    const bundleUrl = pathToFileURL(bundlePath).href
    const fresh = await import(bundleUrl + '?v=0.1.12-fixture')
    assert.deepEqual(Object.keys(fresh).sort(), Object.keys(old).sort())
    for (const platform of ['linux-x64', 'windows-x64']) {
      const compiled = fresh.compileMiningJob(job, fresh.miningAdapterRegistry.require('nonsenseminer'), platform)
      assert.equal(compiled.process.nonsenseWorkers, 3)
      assert.equal(compiled.process.env.GOMAXPROCS, '1')
    }
    await fs.appendFile(bundlePath, '\nexport const UPDATE_TEST_SENTINEL = "next fixture release";\n')
    const next = await import(bundleUrl + '?v=next-fixture')
    assert.equal(next.UPDATE_TEST_SENTINEL, 'next fixture release')
    assert.equal(fresh.UPDATE_TEST_SENTINEL, undefined)
    assert.equal(next.compileMiningJob(job, next.nonsenseAdapter, 'linux-x64').process.nonsenseWorkers, 3)
  } finally { await fs.rm(temp, { recursive: true, force: true }) }
})

test('the packaged runtime launches and stops all three fixture workers', { skip: process.platform === 'win32' }, async () => {
  const root = path.resolve(__dirname, '..')
  const runtime = await import(pathToFileURL(path.join(root, 'dist/src/runtime-bundle.js')).href + '?three-worker-fixture')
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'mining-three-workers-'))
  let running
  try {
    const compiled = runtime.compileMiningJob(fixtureJob(), runtime.nonsenseAdapter, 'linux-x64')
    const exe = path.join(temp, compiled.process.executableRelativePath)
    await fs.mkdir(path.dirname(exe), { recursive: true })
    await fs.writeFile(exe, '#!/usr/bin/env node\nconst fs = require("node:fs"); fs.writeFileSync("pid-"+process.pid, String(process.pid)); setInterval(()=>console.log("Current hash rate is 100.00 H/s"), 50);\n', { mode: 0o755 })
    running = await runtime.launchMiningProcess(temp, compiled.process)
    let output = ''
    running.child.stdout.on('data', bytes => { output += bytes.toString() })
    const deadline = Date.now() + 10_000
    while (!output.includes('Hashrate: 300 H/s') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 30))
    assert.match(output, /Hashrate: 300 H\/s/)
    for (const worker of [1, 2, 3]) assert(output.includes(`[NNN worker ${worker}/3]`))
    const pids = (await fs.readdir(path.dirname(exe))).filter(name => name.startsWith('pid-')).map(name => Number(name.slice(4)))
    assert.equal(pids.length, 3)
    await running.stop(100)
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  } finally {
    if (running) await running.stop(100)
    await fs.rm(temp, { recursive: true, force: true })
  }
})
