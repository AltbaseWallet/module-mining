import type { CompiledMiningJob, MinerAdapter, SecretBinding } from '../types.js'
import { appendAdapterOptions, jobFilePath, minerVersionPath, parseStratumPoolUrl, redactProcessInput } from './common.js'

const options = {
  '--cpu-priority': { type: 'number', argument: '--cpu-priority', minimum: 0, maximum: 5 },
  '--cpu-max-threads-hint': { type: 'number', argument: '--cpu-max-threads-hint', minimum: 1, maximum: 100 },
  '--health-print-time': { type: 'number', argument: '--health-print-time', minimum: 1, maximum: 3600 },
  '--log-file': { type: 'string', argument: '--log-file', pathKind: 'job-relative' },
  '--no-color': { type: 'boolean', argument: '--no-color' },
  '--no-huge-pages': { type: 'boolean', argument: '--no-huge-pages' },
  '--print-time': { type: 'number', argument: '--print-time', minimum: 1, maximum: 3600 },
  '--verbose': { type: 'boolean', argument: '--verbose' },
} as const

const secretToken = (index: number) => `__ALTBASE_MINING_SECRET_${index}__`

export const xmrigAdapter: MinerAdapter = {
  id: 'xmrig',
  adapterVersion: '1.0.0',
  displayName: 'XMRig',
  algorithms: ['gr', 'kawpow', 'rx/0', 'rx/arq', 'rx/keva', 'rx/wow'],
  platforms: {
    'windows-x64': { executable: 'xmrig.exe' },
    'linux-x64': { executable: 'xmrig' },
    'macos-x64': { executable: 'xmrig' },
    'macos-arm64': { executable: 'xmrig' },
  },
  options,
  supportsMinerVersion: (version) => /^6\.\d+\.\d+$/.test(version),
  compile: ({ job, platform, expandUsername }): CompiledMiningJob => {
    const platformSpec = xmrigAdapter.platforms[platform]
    if (!platformSpec) throw new Error(`XMRig is not available for ${platform}`)
    if (job.devices.mode !== 'cpu') throw new Error('This XMRig package supports CPU mode only')

    const secretBindings: SecretBinding[] = []
    const pools = [...job.pools]
      .sort((left, right) => left.priority - right.priority)
      .map((pool, index) => {
        parseStratumPoolUrl(pool.url, 'XMRig')
        const token = pool.passwordRef ? secretToken(index) : 'x'
        if (pool.passwordRef) secretBindings.push({
          target: 'generatedFile',
          fileIndex: 1,
          token,
          secretRef: pool.passwordRef,
        })
        return {
          algo: job.algorithm,
          url: pool.url,
          user: expandUsername(pool.usernameTemplate),
          pass: token,
          keepalive: true,
          enabled: true,
          tls: pool.url.startsWith('stratum+ssl://'),
        }
      })

    const nativeConfig = {
      autosave: false,
      background: false,
      colors: false,
      title: false,
      randomx: { mode: 'auto', '1gb-pages': false },
      cpu: {
        enabled: true,
        'huge-pages': true,
        'max-threads-hint': 100,
      },
      opencl: { enabled: false },
      cuda: { enabled: false },
      pools,
      http: {
        enabled: job.api.enabled,
        host: job.api.host,
        port: job.api.port,
        restricted: true,
        'access-token': null,
      },
    }
    const nativeConfigPath = jobFilePath(job.id, 'runtime/xmrig.config.json')
    const args = ['--config', nativeConfigPath, '--no-title']
    const env: Record<string, string> = {}
    if (job.devices.cpuThreads !== undefined) args.push('--threads', String(job.devices.cpuThreads))
    appendAdapterOptions(job, options, args, env)

    const executableRelativePath = minerVersionPath('xmrig', job.miner.version, platformSpec.executable)
    const outputLogRelativePath = typeof job.options['--log-file'] === 'string'
      ? jobFilePath(job.id, 'runtime/miner.log')
      : undefined
    const pathBindings = [{ target: 'argument' as const, index: 1, relativePath: nativeConfigPath }]
    if (outputLogRelativePath) {
      const logIndex = args.lastIndexOf('--log-file') + 1
      if (logIndex < 1 || logIndex >= args.length) throw new Error('XMRig log file argument was not rendered')
      args[logIndex] = outputLogRelativePath
      pathBindings.push({ target: 'argument' as const, index: logIndex, relativePath: outputLogRelativePath })
    }
    const redacted = redactProcessInput(args, env, secretBindings)
    return {
      jobId: job.id,
      adapterId: xmrigAdapter.id,
      adapterVersion: xmrigAdapter.adapterVersion,
      generatedFiles: [
        {
          relativePath: jobFilePath(job.id, job.moduleConfigFile),
          content: `${JSON.stringify(job, null, 2)}\n`,
          containsSecrets: false,
        },
        {
          relativePath: nativeConfigPath,
          content: `${JSON.stringify(nativeConfig, null, 2)}\n`,
          containsSecrets: false,
        },
      ],
      process: {
        executableRelativePath,
        cwdRelativePath: `miners/xmrig/${job.miner.version}`,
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
