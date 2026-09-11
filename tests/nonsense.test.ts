import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { compileMiningJob, nonsenseAdapter, type MiningJobConfig } from '../src/index.js'
import { nonsenseOutput } from '../src/runtime/nonsenseOutput.js'

const job = (): MiningJobConfig => ({
 schemaVersion: 1, id: 'nonsense-cpu', name: 'NNN CPU', coinId: 'nonsense', network: 'mainnet',
 algorithm: 'nonsensehash-fishhashplus-1.0.0', payoutAddress: 'nonsense:' + 'q'.repeat(61), workerName: 'fixture',
 miner: { id: 'nonsenseminer', version: '2.3.0', adapterVersion: '1.0.0' }, profile: 'balanced', moduleConfigFile: 'nnn.job.json',
 pools: [{ id: 'nnn-node', name: 'NNN node', url: 'grpc://127.0.0.1:39110', usernameTemplate: '{wallet}', priority: 0 }],
 devices: { mode: 'cpu', ids: ['cpu:0'], cpuThreads: 1, intensity: 'auto' }, api: { enabled: false, host: '127.0.0.1', port: 5000 }, options: {},
 runtime: { reconnectAttempts: 5, connectionTimeoutSeconds: 15, statisticsIntervalSeconds: 10, restartAfterCrash: true, restartDelaySeconds: 15,
 startWithWallet: false, keepRunningAfterWalletClose: false, pauseOnBattery: true, pauseForFullscreen: false, idleOnly: false, idleDelayMinutes: 10 },
})
test('NNN uses official platform executables, selected RPC and public wallet payout', () => {
 for (const platform of ['linux-x64', 'windows-x64'] as const) {
  const j = job(); j.pools[0]!.url = 'grpc://node.example:39112'
  const c = compileMiningJob(j, nonsenseAdapter, platform)
  assert.deepEqual(c.process.args, ['--rpcserver', 'node.example:39112', '--miningaddr', j.payoutAddress, '--light-dataset'])
  assert.equal(c.process.executableRelativePath.endsWith(platform === 'windows-x64' ? '/nonsenseminer.exe' : '/nonsenseminer'), true)
  assert.equal(c.process.stdoutFormat, 'nonsense'); assert.equal(c.process.shell, false)
  assert.deepEqual(c.process.secretBindings, []); assert.deepEqual(c.process.env, { GOMAXPROCS: '1' })
 }
})
test('NNN rejects unsupported hardware/platform and unsafe node options', () => {
 for (const mutate of [
  (j: MiningJobConfig) => { j.devices.mode = 'gpu' },
  (j: MiningJobConfig) => { j.devices.cpuThreads = 0 },
  (j: MiningJobConfig) => { j.network = 'testnet' },
  (j: MiningJobConfig) => { j.api.enabled = true },
  (j: MiningJobConfig) => { j.pools[0]!.url = 'grpc://user:password@node:39110' },
  (j: MiningJobConfig) => { j.pools[0]!.url += '?extra=bad' },
  (j: MiningJobConfig) => { j.pools[0]!.url = 'https://node.example:443' },
  (j: MiningJobConfig) => { j.options['--mine-when-not-synced'] = true },
 ]) { const j = job(); mutate(j); assert.throws(() => compileMiningJob(j, nonsenseAdapter, 'linux-x64')) }
 assert.throws(() => compileMiningJob(job(), nonsenseAdapter, 'macos-arm64'), (error: unknown) => (error as { issues?: { message: string }[] }).issues?.some(issue => /not available/.test(issue.message)) === true)
})
test('NNN catalog uses upstream GitHub ZIPs and no credentials or local paths', async () => {
 const c = JSON.parse(await readFile(new URL('../../catalog/default-catalog.json', import.meta.url), 'utf8'))
 const miner = c.miners.find((m: { id: string }) => m.id === 'nonsenseminer')
 assert.equal(miner.updates.repository, 'nonsense-project/nonsense')
 assert.equal(miner.releases[0].artifacts.length, 2)
 for (const a of miner.releases[0].artifacts) { assert.match(a.url, /^https:\/\/github.com\/nonsense-project\/nonsense\/releases\/download\/v2.3.0\/nonsenseminer-/); assert.equal(a.archive, 'zip') }
 assert.equal(JSON.stringify(c).includes('39119'), false)
 assert.equal(JSON.stringify(c).includes('credentialFile'), false)
})
test('upstream NNN output adapts hashrates across chunks without inventing block acceptance', async () => {
 const stream = nonsenseOutput(); let text = ''; stream.on('data', c => { text += c.toString() })
 stream.write('Generating DAG, please wait ...\nCurrent hash ra')
 stream.write('te is 0.08 Khash/s\r\nSubmitting block ' + 'a'.repeat(64) + '\n')
 stream.end('Current hash rate is 0.37 H/s')
 await new Promise<void>(r => stream.on('end', r))
 assert.match(text, /Hashrate: 80 H\/s/); assert.match(text, /Hashrate: 0.37 H\/s/)
 assert.equal((text.match(/Mining started:/g) || []).length, 1)
 assert.equal(/accepted|shares/i.test(text), false)
})
test('initialization and zero hashrate never announce successful hashing', async () => {
 const stream = nonsenseOutput(); let text = ''; stream.on('data', c => { text += c.toString() })
 stream.end('Nonsensed is not synced. Skipping current block template\nCurrent hash rate is 0.00 Khash/s\n')
 await new Promise<void>(r => stream.on('end', r))
 assert.equal(text.includes('Mining started'), false)
})

test('NNN selects multiple official CPU processes without an unsupported threads flag', () => {
 const j = job(); j.devices.cpuThreads = 4
 const compiled = compileMiningJob(j, nonsenseAdapter, 'linux-x64')
 assert.equal(compiled.process.nonsenseWorkers, 4)
 assert.deepEqual(compiled.process.env, { GOMAXPROCS: '1' })
 assert.equal(compiled.process.args.includes('--threads'), false)
})
