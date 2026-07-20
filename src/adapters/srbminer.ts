import type { CompiledMiningJob, MinerAdapter, SecretBinding } from '../types.js'
import { appendAdapterOptions, jobFilePath, minerVersionPath, parseStratumPoolUrl, redactProcessInput } from './common.js'

const options = {
  '--api-rig-name': { type: 'string', argument: '--api-rig-name' },
  '--extended-log': { type: 'boolean', argument: '--extended-log' },
  '--gpu-progpow-safe': { type: 'boolean', argument: '--gpu-progpow-safe' },
  '--log-file': { type: 'string', argument: '--log-file', pathKind: 'job-relative' },
  '--log-file-mode': { type: 'number', argument: '--log-file-mode', minimum: 0, maximum: 2 },
  '--miner-priority': { type: 'number', argument: '--miner-priority', minimum: 1, maximum: 5 },
} as const

const algorithmNames: Readonly<Record<string, string>> = {
  'gr': 'ghostrider',
  'kawpow': 'kawpow',
  'pearlhash': 'pearlhash',
  'progpow': 'progpow_epic',
  'progpowz': 'progpow_zano',
  'rx/0': 'randomepic',
  'firopow': 'firopow',
  'randomscash': 'randomscash',
}

const poolEndpoint = (urlText: string) => {
  const url = parseStratumPoolUrl(urlText, 'SRBMiner-MULTI')
  return `${url.hostname}:${url.port}`
}

export const srbminerAdapter: MinerAdapter = {
  id: 'srbminer',
  adapterVersion: '1.0.0',
  displayName: 'SRBMiner-MULTI',
  algorithms: Object.keys(algorithmNames),
  platforms: {
    'windows-x64': { executable: 'SRBMiner-MULTI.exe' },
    'linux-x64': { executable: 'SRBMiner-MULTI' },
  },
  options,
  supportsMinerVersion: (version) => /^3\.\d+\.\d+$/.test(version),
  compile: ({ job, platform, expandUsername }): CompiledMiningJob => {
    const platformSpec = srbminerAdapter.platforms[platform]
    if (!platformSpec) throw new Error(`SRBMiner-MULTI is not available for ${platform}`)
    const algorithm = algorithmNames[job.algorithm]
    if (!algorithm) throw new Error(`SRBMiner-MULTI does not map algorithm ${job.algorithm}`)
    if (job.options['--extended-log'] === true && job.pools.some((pool) => pool.passwordRef)) {
      throw new Error('SRBMiner extended logging is not allowed when a pool secret is configured')
    }

    const args: string[] = ['--algorithm', algorithm]
    const env: Record<string, string> = {}
    const secretBindings: SecretBinding[] = []
    for (const pool of [...job.pools].sort((left, right) => left.priority - right.priority)) {
      args.push('--pool', poolEndpoint(pool.url), '--wallet', expandUsername(pool.usernameTemplate))
      args.push('--tls', String(pool.url.startsWith('stratum+ssl://')))
      if (pool.passwordRef) {
        args.push('--password', `<secret:${pool.passwordRef}>`)
        secretBindings.push({ target: 'argument', index: args.length - 1, secretRef: pool.passwordRef })
      } else {
        args.push('--password', 'x')
      }
    }

    if (job.devices.mode === 'cpu') {
      args.push('--disable-gpu', '--cpu-threads', String(job.devices.cpuThreads ?? 1))
    } else {
      args.push('--disable-cpu', '--gpu-id', job.devices.ids.join(','))
      if (job.devices.intensity !== 'auto') args.push('--gpu-intensity', String(job.devices.intensity))
      if (job.devices.temperatureLimitCelsius !== undefined) {
        args.push('--gpu-off-temperature', String(job.devices.temperatureLimitCelsius))
      }
    }
    if (job.algorithm === 'gr') args.push('--disable-extranonce-subscribe')
    args.push('--give-up-limit', String(job.runtime.reconnectAttempts), '--retry-time', String(job.runtime.restartDelaySeconds))
    appendAdapterOptions(job, options, args, env)

    const executableRelativePath = minerVersionPath('srbminer', job.miner.version, platformSpec.executable)
    const outputLogRelativePath = typeof job.options['--log-file'] === 'string'
      ? jobFilePath(job.id, 'runtime/miner.log')
      : undefined
    const pathBindings = []
    if (outputLogRelativePath) {
      const logIndex = args.lastIndexOf('--log-file') + 1
      if (logIndex < 1 || logIndex >= args.length) throw new Error('SRBMiner log file argument was not rendered')
      args[logIndex] = outputLogRelativePath
      pathBindings.push({ target: 'argument' as const, index: logIndex, relativePath: outputLogRelativePath })
    }
    const redacted = redactProcessInput(args, env, secretBindings)
    return {
      jobId: job.id,
      adapterId: srbminerAdapter.id,
      adapterVersion: srbminerAdapter.adapterVersion,
      generatedFiles: [{
        relativePath: jobFilePath(job.id, job.moduleConfigFile),
        content: `${JSON.stringify(job, null, 2)}\n`,
        containsSecrets: false,
      }],
      process: {
        executableRelativePath,
        cwdRelativePath: `miners/srbminer/${job.miner.version}`,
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
