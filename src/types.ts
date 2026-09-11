export const MINING_JOB_SCHEMA_VERSION = 1 as const

export type HostPlatform = 'windows-x64' | 'linux-x64' | 'macos-x64' | 'macos-arm64'
export type ConfigProfile = 'efficiency' | 'balanced' | 'maximum' | 'custom'
export type MiningOptionValue = string | number | boolean

export type MiningPoolConfig = {
  id: string
  name: string
  url: string
  usernameTemplate: string
  passwordRef?: string
  priority: number
}

export type MiningDeviceConfig = {
  mode: 'cpu' | 'gpu'
  ids: string[]
  intensity: 'auto' | number
  powerLimitPercent?: number
  temperatureLimitCelsius?: number
  cpuThreads?: number
}

export type MiningApiConfig = {
  enabled: boolean
  host: '127.0.0.1' | '::1'
  port: number
}

export type MiningRuntimeConfig = {
  reconnectAttempts: number
  connectionTimeoutSeconds: number
  statisticsIntervalSeconds: number
  restartAfterCrash: boolean
  restartDelaySeconds: number
  startWithWallet: boolean
  keepRunningAfterWalletClose: boolean
  pauseOnBattery: boolean
  pauseForFullscreen: boolean
  idleOnly: boolean
  idleDelayMinutes: number
}

export type MiningJobConfig = {
  schemaVersion: typeof MINING_JOB_SCHEMA_VERSION
  id: string
  name: string
  coinId: string
  network: string
  algorithm: string
  payoutAddress: string
  workerName: string
  miner: {
    id: string
    version: string
    adapterVersion: string
  }
  profile: ConfigProfile
  moduleConfigFile: string
  pools: MiningPoolConfig[]
  devices: MiningDeviceConfig
  api: MiningApiConfig
  options: Record<string, MiningOptionValue>
  runtime: MiningRuntimeConfig
}

export type ValidationIssue = {
  path: string
  message: string
}

export type AdapterOptionSpec = {
  type: 'string' | 'number' | 'boolean'
  argument?: string
  environment?: string
  minimum?: number
  maximum?: number
  allowedValues?: readonly MiningOptionValue[]
  pathKind?: 'job-relative'
}

export type GeneratedFile = {
  relativePath: string
  content: string
  containsSecrets: false
}

export type SecretBinding =
  | { target: 'argument'; index: number; secretRef: string }
  | { target: 'environment'; key: string; secretRef: string }
  | { target: 'generatedFile'; fileIndex: number; token: string; secretRef: string }

export type ProcessPathBinding = {
  target: 'argument'
  index: number
  relativePath: string
}

export type ProcessLaunchSpec = {
  stdoutFormat?: 'nonsense'
  nonsenseWorkers?: number
  executableRelativePath: string
  cwdRelativePath: string
  outputLogRelativePath?: string
  args: string[]
  env: Record<string, string>
  shell: false
  secretBindings: SecretBinding[]
  pathBindings?: ProcessPathBinding[]
}

export type CompiledMiningJob = {
  jobId: string
  adapterId: string
  adapterVersion: string
  generatedFiles: GeneratedFile[]
  process: ProcessLaunchSpec
  redactedPreview: {
    executableRelativePath: string
    args: string[]
    env: Record<string, string>
  }
}

export type MaterializedMiningJob = {
  generatedFiles: Array<Omit<GeneratedFile, 'containsSecrets'> & { containsSecrets: boolean }>
  process: ProcessLaunchSpec
}

export type AdapterCompileContext = {
  job: MiningJobConfig
  platform: HostPlatform
  expandUsername(template: string): string
}

export type MinerAdapter = {
  id: string
  adapterVersion: string
  displayName: string
  algorithms: readonly string[]
  platforms: Partial<Record<HostPlatform, { executable: string }>>
  options: Readonly<Record<string, AdapterOptionSpec>>
  supportsMinerVersion(version: string): boolean
  compile(context: AdapterCompileContext): CompiledMiningJob
}

export type SecretResolver = {
  resolve(secretRef: string): Promise<string>
}
