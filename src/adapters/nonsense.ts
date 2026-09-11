import type { CompiledMiningJob, MinerAdapter } from '../types.js'
import { jobFilePath, minerVersionPath } from './common.js'

// Official standalone CPU miner; downloaded by the ordinary module installer.
export const nonsenseAdapter: MinerAdapter = {
  id: 'nonsenseminer',
  adapterVersion: '1.0.0',
  displayName: 'Nonsense CPU Solo',
  algorithms: ['nonsensehash-fishhashplus-1.0.0'],
  platforms: {
    'linux-x64': { executable: 'nonsenseminer' },
    'windows-x64': { executable: 'nonsenseminer.exe' },
  },
  options: {},
  supportsMinerVersion: version => /^2\.3\.\d+$/.test(version),
  compile: ({ job, platform }): CompiledMiningJob => {
    const spec = nonsenseAdapter.platforms[platform]
    if (!spec) throw new Error(`Nonsense CPU miner is not available for ${platform}`)
    if (job.coinId !== 'nonsense' || !['mainnet', 'nonsense-mainnet'].includes(job.network)) throw new Error('Nonsense mainnet is required')
    if (job.devices.mode !== 'cpu' || !Number.isSafeInteger(job.devices.cpuThreads) || job.devices.cpuThreads! < 1) throw new Error('Choose a positive number of Nonsense CPU workers')
    if (job.api.enabled) throw new Error('Nonsense CPU miner has no statistics HTTP API')
    if (job.pools.length !== 1) throw new Error('Choose one direct node RPC endpoint')
    const pool = job.pools[0]!
    const url = new URL(pool.url)
    if (url.protocol !== 'grpc:' || !url.hostname || !url.port || Number(url.port) < 1
      || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) {
      throw new Error('Use a direct node endpoint in grpc://host:port format')
    }
    if (pool.passwordRef || pool.usernameTemplate !== '{wallet}') throw new Error('Direct RPC uses the wallet payout address without pool credentials or worker suffixes')
    if (!/^nonsense:[a-z0-9]{61}$/.test(job.payoutAddress)) throw new Error('A mainnet Nonsense payout address is required')
    const executableRelativePath = minerVersionPath(nonsenseAdapter.id, job.miner.version, spec.executable)
    const args = ['--rpcserver', url.host, '--miningaddr', job.payoutAddress, '--light-dataset']
    const env = { GOMAXPROCS: '1' }
    return {
      jobId: job.id,
      adapterId: nonsenseAdapter.id,
      adapterVersion: nonsenseAdapter.adapterVersion,
      generatedFiles: [{ relativePath: jobFilePath(job.id, job.moduleConfigFile), content: JSON.stringify(job, null, 2) + '\n', containsSecrets: false }],
      process: { executableRelativePath, cwdRelativePath: `miners/nonsenseminer/${job.miner.version}`, args, env,
        shell: false, secretBindings: [], stdoutFormat: 'nonsense', nonsenseWorkers: job.devices.cpuThreads },
      redactedPreview: { executableRelativePath, args: [...args], env: { ...env } },
    }
  },
}
