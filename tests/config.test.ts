import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  canonicalizeCatalog,
  compileMiningJob,
  downloadVerifiedArtifact,
  loadMiningJob,
  materializeMiningJob,
  miningAdapterRegistry,
  parseMiningJob,
  qliClientAdapter,
  removeMiningJob,
  rigelAdapter,
  srbminerAdapter,
  saveMiningJob,
  validateMiningJob,
  validateBundledCatalogShape,
  verifySignedCatalog,
  xmrigAdapter,
  type MiningCatalog,
  type MiningJobConfig,
  type SignedMiningCatalog,
} from '../src/index.js'

const makeJob = (): MiningJobConfig => ({
  schemaVersion: 1,
  id: 'zano-gpu',
  name: 'Zano GPU',
  coinId: 'zano',
  network: 'zano-mainnet',
  algorithm: 'progpowz',
  payoutAddress: 'Zx7mB2aK8v4sC6pQ9nL3m3Qp',
  workerName: 'Altbase-PC',
  miner: { id: 'rigel', version: '1.23.2', adapterVersion: '1.0.0' },
  profile: 'balanced',
  moduleConfigFile: 'zano-gpu.job.json',
  pools: [{
    id: 'woolypooly-zano-eu',
    name: 'WoolyPooly EU',
    url: 'stratum+ssl://pool.eu.woolypooly.com:3140',
    usernameTemplate: '{wallet}.{worker}',
    passwordRef: 'pool-password',
    priority: 0,
  }],
  devices: {
    mode: 'gpu',
    ids: ['0'],
    intensity: 'auto',
    powerLimitPercent: 75,
    temperatureLimitCelsius: 78,
  },
  api: { enabled: true, host: '127.0.0.1', port: 5000 },
  options: {
    '--hashrate-avg': 10,
    '--log-file': 'logs/rigel.log',
    '--no-colour': true,
  },
  runtime: {
    reconnectAttempts: 5,
    connectionTimeoutSeconds: 15,
    statisticsIntervalSeconds: 10,
    restartAfterCrash: true,
    restartDelaySeconds: 15,
    startWithWallet: false,
    keepRunningAfterWalletClose: false,
    pauseOnBattery: true,
    pauseForFullscreen: true,
    idleOnly: false,
    idleDelayMinutes: 10,
  },
})

test('validates a normalized mining job without storing a secret value', () => {
  const job = makeJob()
  assert.deepEqual(validateMiningJob(job), [])
  assert.equal(parseMiningJob(job), job)
  assert.equal(JSON.stringify(job).includes('actual-secret'), false)
})

test('rejects unknown fields, remote API binding, URL credentials, and secret option values', () => {
  const unsafe = structuredClone(makeJob()) as MiningJobConfig & { command?: string }
  unsafe.command = 'powershell -Command anything'
  unsafe.api.host = '::1'
  ;(unsafe.api as { host: string }).host = '0.0.0.0'
  unsafe.pools[0]!.url = 'stratum+ssl://user:pass@pool.example.com:443'
  unsafe.options['--api-token'] = 'plaintext'
  const issues = validateMiningJob(unsafe)
  assert.ok(issues.some((issue) => issue.path === '$.command'))
  assert.ok(issues.some((issue) => issue.path === '$.api.host'))
  assert.ok(issues.some((issue) => issue.path === '$.pools[0].url'))
  assert.ok(issues.some((issue) => issue.path === '$.options.--api-token'))
})

test('compiles Rigel to a direct argument array and redacts pool secrets', async () => {
  const compiled = compileMiningJob(makeJob(), rigelAdapter, 'windows-x64')
  assert.equal(compiled.process.shell, false)
  assert.equal(compiled.process.executableRelativePath, 'miners/rigel/1.23.2/rigel.exe')
  assert.deepEqual(compiled.process.args.slice(0, 7), [
    '--algorithm', 'progpowz',
    '--url', 'stratum+ssl://pool.eu.woolypooly.com:3140',
    '--username', 'Zx7mB2aK8v4sC6pQ9nL3m3Qp.Altbase-PC',
    '--password',
  ])
  assert.equal(compiled.redactedPreview.args.includes('<secret>'), true)
  assert.equal(compiled.redactedPreview.args.includes('actual-secret'), false)

  const materialized = await materializeMiningJob(compiled, { resolve: async () => 'actual-secret' })
  assert.equal(materialized.process.args.includes('actual-secret'), true)
  assert.equal(materialized.process.secretBindings.length, 0)
  assert.equal(materialized.generatedFiles[0]!.content.includes('actual-secret'), false)
})

test('renders an XMRig native config and injects secrets only into the runtime file', async () => {
  const job = makeJob()
  job.id = 'raptoreum-cpu'
  job.name = 'Raptoreum CPU'
  job.coinId = 'raptoreum'
  job.network = 'raptoreum-mainnet'
  job.algorithm = 'gr'
  job.miner = { id: 'xmrig', version: '6.25.0', adapterVersion: '1.0.0' }
  job.moduleConfigFile = 'raptoreum-cpu.job.json'
  job.devices = { mode: 'cpu', ids: ['cpu:0'], intensity: 'auto', cpuThreads: 20, temperatureLimitCelsius: 82 }
  job.options = { '--no-color': true, '--print-time': 10 }

  const compiled = compileMiningJob(job, xmrigAdapter, 'macos-x64')
  assert.equal(compiled.generatedFiles.length, 2)
  assert.deepEqual(compiled.process.args.slice(0, 4), [
    '--config',
    'jobs/raptoreum-cpu/runtime/xmrig.config.json',
    '--no-title',
    '--threads',
  ])
  assert.deepEqual(compiled.process.pathBindings, [{
    target: 'argument',
    index: 1,
    relativePath: 'jobs/raptoreum-cpu/runtime/xmrig.config.json',
  }])
  assert.equal(compiled.process.args[4], '20')
  assert.equal(compiled.generatedFiles[1]!.content.includes('actual-secret'), false)
  assert.equal(compiled.generatedFiles[1]!.content.includes('__ALTBASE_MINING_SECRET_0__'), true)
  assert.equal(JSON.parse(compiled.generatedFiles[1]!.content).cpu['max-threads-hint'], 100)

  const materialized = await materializeMiningJob(compiled, { resolve: async () => 'actual-secret' })
  assert.equal(materialized.generatedFiles[0]!.containsSecrets, false)
  assert.equal(materialized.generatedFiles[0]!.content.includes('actual-secret'), false)
  assert.equal(materialized.generatedFiles[1]!.containsSecrets, true)
  assert.equal(materialized.generatedFiles[1]!.content.includes('actual-secret'), true)
  assert.deepEqual(materialized.process.pathBindings, compiled.process.pathBindings)
})

test('compiles SRBMiner CPU and GPU jobs without a command shell', () => {
  const gpuJob = makeJob()
  gpuJob.miner = { id: 'srbminer', version: '3.4.6', adapterVersion: '1.0.0' }
  delete gpuJob.pools[0]!.passwordRef
  gpuJob.options = { '--extended-log': true, '--log-file': 'logs/zano-srb.log' }
  const gpu = compileMiningJob(gpuJob, srbminerAdapter, 'windows-x64')
  assert.equal(gpu.process.executableRelativePath, 'miners/srbminer/3.4.6/SRBMiner-MULTI.exe')
  assert.equal(gpu.process.outputLogRelativePath, 'jobs/zano-gpu/runtime/miner.log')
  assert.ok(gpu.process.pathBindings?.some((binding) => binding.relativePath === 'jobs/zano-gpu/runtime/miner.log'))
  assert.ok(gpu.process.args.includes('--disable-cpu'))
  assert.ok(gpu.process.args.includes('progpow_zano'))

  const cpuJob = makeJob()
  cpuJob.id = 'epic-cpu'
  cpuJob.name = 'Epic CPU'
  cpuJob.coinId = 'epic'
  cpuJob.algorithm = 'rx/0'
  cpuJob.miner = { id: 'srbminer', version: '3.4.6', adapterVersion: '1.0.0' }
  cpuJob.moduleConfigFile = 'epic-cpu.job.json'
  cpuJob.devices = { mode: 'cpu', ids: ['cpu:0'], intensity: 'auto', cpuThreads: 8 }
  cpuJob.options = {}
  const cpu = compileMiningJob(cpuJob, srbminerAdapter, 'linux-x64')
  assert.ok(cpu.process.args.includes('--disable-gpu'))
  assert.ok(cpu.process.args.includes('randomepic'))
  assert.equal(cpu.process.args.includes('--disable-extranonce-subscribe'), false)
  assert.equal(cpu.process.args.includes('--api-enable'), false)
  assert.equal(cpu.process.args.includes('--api-port'), false)

  cpuJob.id = 'raptoreum-cpu'
  cpuJob.coinId = 'raptoreum'
  cpuJob.algorithm = 'gr'
  const ghostrider = compileMiningJob(cpuJob, srbminerAdapter, 'linux-x64')
  assert.ok(ghostrider.process.args.includes('--disable-extranonce-subscribe'))

  cpuJob.pools[0]!.passwordRef = 'pool-password'
  cpuJob.options = { '--extended-log': true }
  assert.throws(
    () => compileMiningJob(cpuJob, srbminerAdapter, 'linux-x64'),
    /extended logging is not allowed/,
  )
})

test('compiles QLI Client to one CPU thread with GPU and client auto-update disabled', () => {
  const job = makeJob()
  job.id = 'qubic-cpu'
  job.name = 'Qubic CPU'
  job.coinId = 'qubic'
  job.network = 'mainnet'
  job.algorithm = 'qubic-upow'
  job.payoutAddress = 'NQXJXPZEAXOPRDEBGLJBFARYBAABTEBAHZBNIKQWDEYZOADDXOSDNUTEZEBO'
  job.workerName = 'Altbase-PC'
  job.miner = { id: 'qli-client', version: '3.6.1', adapterVersion: '1.0.0' }
  job.moduleConfigFile = 'qubic-cpu.job.json'
  job.pools = [{
    id: 'qubic-qli-registerless',
    name: 'Qubic.li Registerless',
    url: 'wss://wps.qubic.li/ws',
    usernameTemplate: '{wallet}',
    priority: 0,
  }]
  job.devices = { mode: 'cpu', ids: ['cpu:0'], intensity: 'auto', cpuThreads: 1 }
  job.options = {}

  const compiled = compileMiningJob(job, qliClientAdapter, 'windows-x64')
  assert.equal(compiled.process.executableRelativePath, 'miners/qli-client/3.6.1/qli-Client.exe')
  assert.equal(compiled.process.cwdRelativePath, 'jobs/qubic-cpu/runtime')
  assert.equal(compiled.process.outputLogRelativePath, undefined)
  assert.ok(compiled.process.args.includes('--ClientSettings:Trainer:CpuThreads=1'))
  assert.ok(compiled.process.args.includes('--ClientSettings:Trainer:Gpu=false'))
  assert.ok(compiled.process.args.includes('--ClientSettings:AutoUpdate=false'))
  assert.ok(compiled.process.args.includes('--ClientSettings:PoolAddress=wss://wps.qubic.li/ws'))
  assert.equal(compiled.process.shell, false)
})

test('bundled catalog exposes only locally runnable CPU coins and correct secure pool endpoints', async () => {
  const filename = new URL('../../catalog/default-catalog.json', import.meta.url)
  const catalog = JSON.parse(await readFile(filename, 'utf8')) as {
    coins: Array<{
      id: string
      algorithms: string[]
      hardware: string[]
      localMinerIds: string[]
    }>
    miners: Array<{
      id: string
      hardware: string[]
      releases: Array<{
        algorithms: string[]
        artifacts: Array<{ platform: string }>
      }>
    }>
    pools: Array<{
      id: string
      coinId: string
      algorithm: string
      feePercent: number
      endpoints: Array<{ url: string; tls: boolean }>
    }>
  }
  validateBundledCatalogShape(catalog as never)
  const adapters = new Map([
    [qliClientAdapter.id, qliClientAdapter],
    [srbminerAdapter.id, srbminerAdapter],
    [xmrigAdapter.id, xmrigAdapter],
  ])
  const locallyRunnableCpuCoins = catalog.coins.filter((coin) => coin.hardware.includes('cpu') && coin.localMinerIds.some((minerId) => {
    const miner = catalog.miners.find((entry) => entry.id === minerId)
    const adapter = adapters.get(minerId)
    return Boolean(miner && adapter && coin.algorithms.some((algorithm) => adapter.algorithms.includes(algorithm)
      && miner.hardware.includes('cpu')
      && miner.releases.some((release) => release.algorithms.includes(algorithm)
        && release.artifacts.some((artifact) => artifact.platform === 'windows-x64'))))
  }))
  assert.deepEqual(locallyRunnableCpuCoins.map((coin) => coin.id).sort(), ['epic', 'monero', 'qubic', 'raptoreum', 'scash'])

  const epic = catalog.pools.find((pool) => pool.id === 'epic-iniaku-asia')
  assert.equal(epic?.feePercent, 2)
  assert.deepEqual(epic?.endpoints, [
    { url: 'stratum+ssl://epic.iniaku.my.id:3334', tls: true },
    { url: 'stratum+tcp://epic.iniaku.my.id:3333', tls: false },
  ])

  const flockpool = catalog.pools.find((pool) => pool.id === 'raptoreum-flockpool-eu')
  assert.equal(flockpool?.feePercent, 1.5)
  assert.deepEqual(flockpool?.endpoints, [
    { url: 'stratum+ssl://eu.flockpool.com:5555', tls: true },
    { url: 'stratum+tcp://eu.flockpool.com:4444', tls: false },
  ])

  const scash = catalog.pools.find((pool) => pool.id === 'scash-cedric-crispin-asia')
  assert.equal(scash?.coinId, 'scash')
  assert.equal(scash?.algorithm, 'randomscash')
  assert.deepEqual(scash?.endpoints, [
    { url: 'stratum+ssl://satoshicash.cedric-crispin.com:4475', tls: true },
    { url: 'stratum+tcp://satoshicash.cedric-crispin.com:4474', tls: false },
  ])

  const qubic = catalog.pools.find((pool) => pool.id === 'qubic-qli-registerless')
  assert.equal(qubic?.coinId, 'qubic')
  assert.equal(qubic?.algorithm, 'qubic-upow')
  assert.deepEqual(qubic?.endpoints, [
    { url: 'wss://wps.qubic.li/ws', tls: true },
  ])

  const monero = catalog.pools.find((pool) => pool.id === 'monero-moneroocean-global')
  assert.equal(monero?.coinId, 'monero')
  assert.equal(monero?.algorithm, 'rx/0')
  assert.deepEqual(monero?.endpoints, [
    { url: 'stratum+ssl://gulf.moneroocean.stream:20128', tls: true },
    { url: 'stratum+tcp://gulf.moneroocean.stream:10128', tls: false },
  ])
})

test('compiles every declared local coin, algorithm, miner, and platform combination', async () => {
  const filename = new URL('../../catalog/default-catalog.json', import.meta.url)
  const catalog = JSON.parse(await readFile(filename, 'utf8')) as MiningCatalog
  validateBundledCatalogShape(catalog)
  const combinations: string[] = []

  for (const coin of catalog.coins || []) {
    for (const minerId of coin.localMinerIds) {
      const miner = catalog.miners.find((entry) => entry.id === minerId)
      const adapter = miningAdapterRegistry.require(minerId)
      assert.ok(miner, `Missing catalog miner ${minerId}`)
      for (const release of miner.releases) {
        for (const algorithm of coin.algorithms) {
          if (!release.algorithms.includes(algorithm) || !adapter.algorithms.includes(algorithm)) continue
          const modes = coin.algorithmHardware?.[algorithm] || coin.hardware
          const mode = modes.includes('cpu') && miner.hardware.includes('cpu') ? 'cpu'
            : modes.includes('gpu') && miner.hardware.some((entry) => ['gpu', 'amd', 'nvidia', 'intel'].includes(entry)) ? 'gpu'
            : null
          if (!mode) continue
          for (const artifact of release.artifacts) {
            if (!adapter.platforms[artifact.platform]) continue
            const pool = catalog.pools.find((entry) => entry.coinId === coin.id && entry.algorithm === algorithm)
            const endpoint = pool?.endpoints.find((entry) => entry.tls) || pool?.endpoints[0]
            const job = makeJob()
            job.id = `${coin.id}-${minerId}-${algorithm.replaceAll('/', '-')}`.slice(0, 64)
            job.name = `${coin.name} ${miner.displayName}`
            job.coinId = coin.id
            job.network = 'mainnet'
            job.algorithm = algorithm
            job.payoutAddress = coin.id === 'qubic'
              ? 'NQXJXPZEAXOPRDEBGLJBFARYBAABTEBAHZBNIKQWDEYZOADDXOSDNUTEZEBO'
              : coin.id === 'nonsense' ? 'nonsense:' + 'q'.repeat(61) : 'AltbasePublicPayoutAddress123456789'
            job.miner = { id: miner.id, version: release.version, adapterVersion: release.adapterVersion }
            job.moduleConfigFile = `${job.id.slice(0, 48)}.job.json`
            job.pools = [{
              id: pool?.id || `${coin.id}-test-pool`,
              name: pool?.displayName || 'Compilation test pool',
              url: endpoint?.url || 'stratum+ssl://pool.example.com:443',
              usernameTemplate: pool?.usernameTemplate || '{wallet}.{worker}',
              priority: 0,
            }]
            job.devices = mode === 'cpu'
              ? { mode: 'cpu', ids: ['cpu:0'], intensity: 'auto', cpuThreads: 1 }
              : { mode: 'gpu', ids: ['0'], intensity: 'auto', temperatureLimitCelsius: 78 }
            job.api = { enabled: miner.secureLocalApi, host: '127.0.0.1', port: 5000 }
            job.options = {}
            job.runtime.pauseForFullscreen = false

            const compiled = compileMiningJob(job, adapter, artifact.platform)
            assert.equal(compiled.process.shell, false)
            assert.equal(compiled.adapterId, miner.id)
            combinations.push(`${coin.id}:${algorithm}:${miner.id}:${artifact.platform}`)
          }
        }
      }
    }
  }

  assert.equal(combinations.length, 44)
  assert.equal(combinations.filter((entry) => entry.endsWith(':windows-x64')).length, 20)
  assert.equal(combinations.filter((entry) => entry.endsWith(':linux-x64')).length, 20)
  assert.equal(combinations.filter((entry) => entry.endsWith(':macos-x64')).length, 2)
  assert.equal(combinations.filter((entry) => entry.endsWith(':macos-arm64')).length, 2)
  assert.equal(new Set(combinations).size, combinations.length)
})

test('saves and reloads validated jobs atomically', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'altbase-mining-test-'))
  try {
    const job = makeJob()
    await saveMiningJob(root, job)
    const loaded = await loadMiningJob(root, job.id, job.moduleConfigFile)
    assert.deepEqual(loaded, job)
    const saved = await readFile(path.join(root, 'jobs', job.id, job.moduleConfigFile), 'utf8')
    assert.equal(saved.includes('actual-secret'), false)
    await removeMiningJob(root, job.id)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('finishes a fully downloaded partial artifact without another network request', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'altbase-mining-download-'))
  const destination = path.join(root, 'miner.zip')
  const content = Buffer.from('verified partial artifact')
  await mkdir(root, { recursive: true })
  await writeFile(`${destination}.part`, content)
  const originalFetch = globalThis.fetch
  let fetched = false
  globalThis.fetch = (async () => {
    fetched = true
    throw new Error('Network should not be used')
  }) as typeof fetch
  try {
    await downloadVerifiedArtifact({
      platform: 'windows-x64',
      url: 'https://example.invalid/miner.zip',
      sha256: createHash('sha256').update(content).digest('hex'),
      size: content.length,
      archive: 'zip',
    }, destination)
    assert.equal(fetched, false)
    assert.deepEqual(await readFile(destination), content)
  } finally {
    globalThis.fetch = originalFetch
    await rm(root, { recursive: true, force: true })
  }
})

test('verifies an Ed25519-signed catalog and rejects a modified payload', () => {
  const now = Date.now()
  const catalog: MiningCatalog = {
    schemaVersion: 1,
    generatedAt: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(),
    miners: [{
      id: 'rigel',
      displayName: 'Rigel',
      publisher: 'rigelminer',
      hardware: ['gpu', 'nvidia'],
      secureLocalApi: true,
      sourceUrl: 'https://github.com/rigelminer/rigel',
      updates: {
        provider: 'github-release',
        repository: 'rigelminer/rigel',
        assets: {
          'windows-x64': { nameTemplate: 'rigel-{version}-win.zip', archive: 'zip' },
        },
      },
      releases: [{
        version: '1.23.2',
        adapterVersion: '1.0.0',
        channel: 'stable',
        publishedAt: new Date(now - 10_000).toISOString(),
        sourceUrl: 'https://github.com/rigelminer/rigel/releases/tag/1.23.2',
        license: 'Publisher binary license',
        developerFeePercent: 1,
        algorithms: ['progpowz'],
        artifacts: [{
          platform: 'windows-x64',
          url: 'https://github.com/rigelminer/rigel/releases/download/1.23.2/rigel.zip',
          sha256: 'a'.repeat(64),
          size: 1_024,
          archive: 'zip',
        }],
      }],
    }],
    pools: [],
  }
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const envelope: SignedMiningCatalog = {
    payload: catalog,
    signature: {
      algorithm: 'ed25519',
      keyId: 'test-key-1',
      value: sign(null, Buffer.from(canonicalizeCatalog(catalog), 'utf8'), privateKey).toString('base64'),
    },
  }
  assert.equal(verifySignedCatalog(envelope, publicKey, 'test-key-1', now), catalog)

  envelope.payload.miners[0]!.displayName = 'Modified'
  assert.throws(() => verifySignedCatalog(envelope, publicKey, 'test-key-1', now), /signature verification failed/)
})

test('GrandPool inventory covers all nine chains with explicit pool/solo fees', async () => {
  const catalog=JSON.parse(await readFile(new URL('../../catalog/default-catalog.json',import.meta.url),'utf8')) as MiningCatalog
  const coins=['bitcoin','bitcoincash','zcash','peercoin','digibyte','mwc','pearl','xelis','nexa']
  for(const coin of coins){
    const pools=catalog.pools.filter(pool=>pool.coinId===coin&&pool.displayName.includes('GrandPool'))
    assert.equal(pools.length,6,coin)
    assert.equal(pools.filter(pool=>pool.recommended).length,1,coin)
    assert.equal(pools.find(pool=>pool.recommended)?.feePercent,0)
    for(const pool of pools){
      assert.equal(pool.endpoints.length,2)
      assert.equal(pool.endpoints.filter(endpoint=>endpoint.tls).length,1)
      for(const endpoint of pool.endpoints)assert.ok(new URL(endpoint.url).hostname.endsWith('.grandpool.io'))
      assert.equal(pool.feePercent,pool.displayName.toLowerCase().includes('solo')?1:0)
    }
  }
})
test('Rigel renders XelisHash v3 and Nexa commands on Linux and Windows', () => {
  for(const [coin,algorithm,argument] of [['xelis','xel/v3','xelishashv3'],['nexa','nexapow','nexapow']]){
    const job=makeJob();job.coinId=coin!;job.algorithm=algorithm!
    job.pools[0]!.url=`stratum+ssl://fr.grandpool.io:${coin==='xelis'?2026:2030}`
    for(const platform of ['linux-x64','windows-x64'] as const){
      const compiled=compileMiningJob(job,rigelAdapter,platform)
      assert.ok(compiled.process.args.includes(argument!))
      assert.ok(compiled.process.args.includes(job.pools[0]!.url))
    }
    job.miner.version='1.22.0'
    assert.throws(()=>compileMiningJob(job,rigelAdapter,'linux-x64'),/1.23.2/)
  }
})
