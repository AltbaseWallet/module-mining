import type { CompiledMiningJob, MinerAdapter } from '../types.js'
import { jobFilePath, minerVersionPath, redactProcessInput } from './common.js'

const options = {} as const

export const qliClientAdapter: MinerAdapter = {
  id: 'qli-client',
  adapterVersion: '1.0.0',
  displayName: 'QLI Client',
  algorithms: ['qubic-upow'],
  platforms: {
    'windows-x64': { executable: 'qli-Client.exe' },
    'linux-x64': { executable: 'qli-Client' },
  },
  options,
  supportsMinerVersion: (version) => /^3\.\d+\.\d+$/.test(version),
  compile: ({ job, platform }): CompiledMiningJob => {
    const platformSpec = qliClientAdapter.platforms[platform]
    if (!platformSpec) throw new Error(`QLI Client is not available for ${platform}`)
    if (job.devices.mode !== 'cpu') throw new Error('This QLI Client package supports CPU mode only')
    if (job.pools.length !== 1) throw new Error('QLI Client requires exactly one pool endpoint')

    const pool = new URL(job.pools[0]!.url)
    if (pool.protocol !== 'wss:') throw new Error('QLI Client requires a secure WSS pool endpoint')

    const cpuThreads = job.devices.cpuThreads ?? 1
    const args = [
      `--ClientSettings:PoolAddress=${pool.href}`,
      `--ClientSettings:QubicAddress=${job.payoutAddress}`,
      `--ClientSettings:Alias=${job.workerName}`,
      '--ClientSettings:Pps=true',
      '--ClientSettings:AutoUpdate=false',
      '--ClientSettings:DisplayDetailedHashrates=true',
      '--ClientSettings:Trainer:Cpu=true',
      '--ClientSettings:Trainer:Gpu=false',
      `--ClientSettings:Trainer:CpuThreads=${cpuThreads}`,
    ]
    const env: Record<string, string> = {}
    const executableRelativePath = minerVersionPath('qli-client', job.miner.version, platformSpec.executable)
    const redacted = redactProcessInput(args, env, [])

    return {
      jobId: job.id,
      adapterId: qliClientAdapter.id,
      adapterVersion: qliClientAdapter.adapterVersion,
      generatedFiles: [{
        relativePath: jobFilePath(job.id, job.moduleConfigFile),
        content: `${JSON.stringify(job, null, 2)}\n`,
        containsSecrets: false,
      }],
      process: {
        executableRelativePath,
        cwdRelativePath: jobFilePath(job.id, 'runtime'),
        args,
        env,
        shell: false,
        secretBindings: [],
      },
      redactedPreview: { executableRelativePath, ...redacted },
    }
  },
}
