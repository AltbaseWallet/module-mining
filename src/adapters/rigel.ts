import type { CompiledMiningJob, MinerAdapter, SecretBinding } from '../types.js'
import { appendAdapterOptions, jobFilePath, minerVersionPath, parseStratumPoolUrl, redactProcessInput } from './common.js'

const options = {
  '--hashrate-avg': { type: 'number', argument: '--hashrate-avg', minimum: 1, maximum: 3600 },
  '--power-avg': { type: 'number', argument: '--power-avg', minimum: 1, maximum: 3600 },
  '--log-file': { type: 'string', argument: '--log-file', pathKind: 'job-relative' },
  '--cpu-check': { type: 'boolean', argument: '--cpu-check' },
  '--long-timestamps': { type: 'boolean', argument: '--long-timestamps' },
  '--no-colour': { type: 'boolean', argument: '--no-colour' },
  '--no-pool-url': { type: 'boolean', argument: '--no-pool-url' },
  '--no-tui': { type: 'boolean', argument: '--no-tui' },
  'CUDA_VISIBLE_DEVICES': { type: 'string', environment: 'CUDA_VISIBLE_DEVICES' },
} as const

export const rigelAdapter: MinerAdapter = {
  id: 'rigel',
  adapterVersion: '1.0.0',
  displayName: 'Rigel',
  algorithms: ['autolykos2', 'etchash', 'ethash', 'fishhash', 'kawpow', 'progpowz', 'nexapow', 'xel/v3'],
  platforms: {
    'windows-x64': { executable: 'rigel.exe' },
    'linux-x64': { executable: 'rigel' },
  },
  options,
  supportsMinerVersion: (version) => /^1\.\d+\.\d+$/.test(version),
  compile: ({ job, platform, expandUsername }): CompiledMiningJob => {
    const platformSpec = rigelAdapter.platforms[platform]
    if (!platformSpec) throw new Error(`Rigel is not available for ${platform}`)
    if (job.devices.mode !== 'gpu') throw new Error('Rigel requires GPU mode')
    if (job.devices.ids.some((id) => !/^\d+$/.test(id))) throw new Error('Rigel device identifiers must be numeric GPU indices')

    if (!rigelAdapter.algorithms.includes(job.algorithm)) throw new Error('Unsupported Rigel algorithm')
    if (['xel/v3', 'nexapow'].includes(job.algorithm)) {
      const [major = -1, minor = -1, patch = -1] = job.miner.version.split('.').map(Number)
      if (!(major > 1 || (major === 1 && (minor > 23 || (minor === 23 && patch >= 2))))) {
        throw new Error('Xelis and Nexa require Rigel 1.23.2 or newer')
      }
    }
    const args: string[] = ['--algorithm', job.algorithm === 'xel/v3' ? 'xelishashv3' : job.algorithm]
    const env: Record<string, string> = {}
    const secretBindings: SecretBinding[] = []
    const pools = [...job.pools].sort((left, right) => left.priority - right.priority)
    for (const pool of pools) {
      parseStratumPoolUrl(pool.url, 'Rigel')
      args.push('--url', pool.url, '--username', expandUsername(pool.usernameTemplate))
      if (pool.passwordRef) {
        args.push('--password', `<secret:${pool.passwordRef}>`)
        secretBindings.push({ target: 'argument', index: args.length - 1, secretRef: pool.passwordRef })
      } else {
        args.push('--password', 'x')
      }
    }
    args.push('--devices', job.devices.ids.join(','))
    if (job.devices.temperatureLimitCelsius !== undefined) {
      const stop = job.devices.temperatureLimitCelsius
      args.push('--temp-limit', `tc[${Math.max(40, stop - 10)}-${stop}]`)
    }
    if (job.api.enabled) args.push('--api-bind', `${job.api.host}:${job.api.port}`)
    args.push('--stats-interval', String(job.runtime.statisticsIntervalSeconds))
    appendAdapterOptions(job, options, args, env)

    const executableRelativePath = minerVersionPath('rigel', job.miner.version, platformSpec.executable)
    const outputLogRelativePath = typeof job.options['--log-file'] === 'string'
      ? jobFilePath(job.id, 'runtime/miner.log')
      : undefined
    const pathBindings = []
    if (outputLogRelativePath) {
      const logIndex = args.lastIndexOf('--log-file') + 1
      if (logIndex < 1 || logIndex >= args.length) throw new Error('Rigel log file argument was not rendered')
      args[logIndex] = outputLogRelativePath
      pathBindings.push({ target: 'argument' as const, index: logIndex, relativePath: outputLogRelativePath })
    }
    const redacted = redactProcessInput(args, env, secretBindings)
    return {
      jobId: job.id,
      adapterId: rigelAdapter.id,
      adapterVersion: rigelAdapter.adapterVersion,
      generatedFiles: [{
        relativePath: jobFilePath(job.id, job.moduleConfigFile),
        content: `${JSON.stringify(job, null, 2)}\n`,
        containsSecrets: false,
      }],
      process: {
        executableRelativePath,
        cwdRelativePath: `miners/rigel/${job.miner.version}`,
        outputLogRelativePath,
        args,
        env,
        shell: false,
        secretBindings,
        pathBindings,
      },
      redactedPreview: { executableRelativePath, ...redacted },
    }
  },
}
