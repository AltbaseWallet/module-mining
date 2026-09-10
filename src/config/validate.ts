import { MINING_JOB_SCHEMA_VERSION, type MiningJobConfig, type ValidationIssue } from '../types.js'

const JOB_KEYS = [
  'schemaVersion', 'id', 'name', 'coinId', 'network', 'algorithm',
  'payoutAddress', 'workerName', 'miner', 'profile', 'moduleConfigFile',
  'pools', 'devices', 'api', 'options', 'runtime',
] as const

const MINER_KEYS = ['id', 'version', 'adapterVersion'] as const
const POOL_KEYS = ['id', 'name', 'url', 'usernameTemplate', 'passwordRef', 'priority'] as const
const DEVICE_KEYS = ['mode', 'ids', 'intensity', 'powerLimitPercent', 'temperatureLimitCelsius', 'cpuThreads'] as const
const API_KEYS = ['enabled', 'host', 'port'] as const
const RUNTIME_KEYS = [
  'reconnectAttempts', 'connectionTimeoutSeconds', 'statisticsIntervalSeconds',
  'restartAfterCrash', 'restartDelaySeconds', 'startWithWallet',
  'keepRunningAfterWalletClose', 'pauseOnBattery', 'pauseForFullscreen',
  'idleOnly', 'idleDelayMinutes',
] as const

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/
const ALGORITHM_PATTERN = /^[a-z0-9][a-z0-9._/-]{0,63}$/
const WORKER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/
const CONFIG_FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}\.job\.json$/
const SECRET_REF_PATTERN = /^[a-z0-9][a-z0-9._-]{0,95}$/
const OPTION_KEY_PATTERN = /^(?:--[a-z0-9][a-z0-9-]{0,62}|[A-Z][A-Z0-9_]{0,63})$/
const ALLOWED_POOL_PROTOCOLS = new Set(['stratum+tcp:', 'stratum+ssl:', 'wss:', 'grpc:'])
const PATH_CAPABLE_POOL_PROTOCOLS = new Set(['wss:'])
const ALLOWED_PROFILES = new Set(['efficiency', 'balanced', 'maximum', 'custom'])

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const add = (issues: ValidationIssue[], path: string, message: string) => {
  issues.push({ path, message })
}

const checkKeys = (
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  issues: ValidationIssue[],
) => {
  const allowedSet = new Set(allowed)
  for (const key of Object.keys(value)) {
    if (!allowedSet.has(key)) add(issues, `${path}.${key}`, 'Unknown field')
  }
}

const stringField = (
  value: unknown,
  path: string,
  issues: ValidationIssue[],
  minimumLength = 1,
  maximumLength = 256,
) => {
  if (typeof value !== 'string') {
    add(issues, path, 'Expected a string')
    return undefined
  }
  if (value.length < minimumLength || value.length > maximumLength) {
    add(issues, path, `Length must be ${minimumLength}-${maximumLength}`)
  }
  if (/\p{Cc}/u.test(value)) add(issues, path, 'Control characters are not allowed')
  return value
}

const integerField = (
  value: unknown,
  path: string,
  issues: ValidationIssue[],
  minimum: number,
  maximum: number,
) => {
  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    add(issues, path, `Expected an integer from ${minimum} to ${maximum}`)
    return undefined
  }
  return value as number
}

const booleanField = (value: unknown, path: string, issues: ValidationIssue[]) => {
  if (typeof value !== 'boolean') add(issues, path, 'Expected a boolean')
}

const validatePool = (value: unknown, index: number, issues: ValidationIssue[]) => {
  const path = `$.pools[${index}]`
  if (!isRecord(value)) {
    add(issues, path, 'Expected an object')
    return
  }
  checkKeys(value, POOL_KEYS, path, issues)
  const id = stringField(value.id, `${path}.id`, issues, 1, 64)
  if (id && !ID_PATTERN.test(id)) add(issues, `${path}.id`, 'Invalid identifier')
  stringField(value.name, `${path}.name`, issues, 1, 80)

  const urlText = stringField(value.url, `${path}.url`, issues, 1, 512)
  if (urlText) {
    try {
      const url = new URL(urlText)
      if (!ALLOWED_POOL_PROTOCOLS.has(url.protocol)) add(issues, `${path}.url`, 'Unsupported pool protocol')
      if (!url.hostname) add(issues, `${path}.url`, 'Pool hostname is required')
      if (url.username || url.password) add(issues, `${path}.url`, 'Credentials must not be embedded in the URL')
      if (!PATH_CAPABLE_POOL_PROTOCOLS.has(url.protocol) && url.pathname !== '' && url.pathname !== '/') {
        add(issues, `${path}.url`, 'Pool URL paths are not supported for this protocol')
      }
    } catch {
      add(issues, `${path}.url`, 'Invalid pool URL')
    }
  }

  const username = stringField(value.usernameTemplate, `${path}.usernameTemplate`, issues, 1, 320)
  if (username) {
    for (const match of username.matchAll(/\{([^}]+)\}/g)) {
      if (match[1] !== 'wallet' && match[1] !== 'worker') {
        add(issues, `${path}.usernameTemplate`, `Unsupported placeholder {${match[1] ?? ''}}`)
      }
    }
    if (/[{}]/.test(username.replaceAll('{wallet}', '').replaceAll('{worker}', ''))) {
      add(issues, `${path}.usernameTemplate`, 'Malformed or unsupported placeholder')
    }
  }

  if (value.passwordRef !== undefined) {
    const secretRef = stringField(value.passwordRef, `${path}.passwordRef`, issues, 1, 96)
    if (secretRef && !SECRET_REF_PATTERN.test(secretRef)) add(issues, `${path}.passwordRef`, 'Invalid secret reference')
  }
  integerField(value.priority, `${path}.priority`, issues, 0, 31)
}

const validateDevices = (value: unknown, issues: ValidationIssue[]) => {
  const path = '$.devices'
  if (!isRecord(value)) {
    add(issues, path, 'Expected an object')
    return
  }
  checkKeys(value, DEVICE_KEYS, path, issues)
  if (value.mode !== 'cpu' && value.mode !== 'gpu') add(issues, `${path}.mode`, 'Expected cpu or gpu')
  if (!Array.isArray(value.ids) || value.ids.length < 1 || value.ids.length > 32) {
    add(issues, `${path}.ids`, 'Select 1-32 device identifiers')
  } else {
    const unique = new Set<string>()
    value.ids.forEach((item, index) => {
      const id = stringField(item, `${path}.ids[${index}]`, issues, 1, 64)
      if (id && !/^[A-Za-z0-9][A-Za-z0-9:._-]{0,63}$/.test(id)) add(issues, `${path}.ids[${index}]`, 'Invalid device identifier')
      if (id && unique.has(id)) add(issues, `${path}.ids[${index}]`, 'Duplicate device identifier')
      if (id) unique.add(id)
    })
  }
  if (value.intensity !== 'auto') integerField(value.intensity, `${path}.intensity`, issues, 1, 100)
  if (value.powerLimitPercent !== undefined) integerField(value.powerLimitPercent, `${path}.powerLimitPercent`, issues, 25, 100)
  if (value.temperatureLimitCelsius !== undefined) integerField(value.temperatureLimitCelsius, `${path}.temperatureLimitCelsius`, issues, 40, 100)
  if (value.cpuThreads !== undefined) integerField(value.cpuThreads, `${path}.cpuThreads`, issues, 1, 1024)
  if (value.mode === 'cpu' && value.cpuThreads === undefined) add(issues, `${path}.cpuThreads`, 'CPU jobs require a thread count')
  if (value.mode === 'cpu' && Array.isArray(value.ids) && value.ids.some((id) => typeof id === 'string' && !id.startsWith('cpu'))) {
    add(issues, `${path}.ids`, 'CPU jobs require CPU device identifiers')
  }
  if (value.mode === 'gpu' && Array.isArray(value.ids) && value.ids.some((id) => typeof id === 'string' && !/^\d+$/.test(id))) {
    add(issues, `${path}.ids`, 'GPU jobs require numeric GPU identifiers')
  }
}

const validateApi = (value: unknown, issues: ValidationIssue[]) => {
  const path = '$.api'
  if (!isRecord(value)) {
    add(issues, path, 'Expected an object')
    return
  }
  checkKeys(value, API_KEYS, path, issues)
  booleanField(value.enabled, `${path}.enabled`, issues)
  if (value.host !== '127.0.0.1' && value.host !== '::1') add(issues, `${path}.host`, 'Only loopback API binding is allowed')
  integerField(value.port, `${path}.port`, issues, 1024, 65535)
}

const validateRuntime = (value: unknown, issues: ValidationIssue[]) => {
  const path = '$.runtime'
  if (!isRecord(value)) {
    add(issues, path, 'Expected an object')
    return
  }
  checkKeys(value, RUNTIME_KEYS, path, issues)
  integerField(value.reconnectAttempts, `${path}.reconnectAttempts`, issues, 0, 100)
  integerField(value.connectionTimeoutSeconds, `${path}.connectionTimeoutSeconds`, issues, 3, 300)
  integerField(value.statisticsIntervalSeconds, `${path}.statisticsIntervalSeconds`, issues, 1, 300)
  booleanField(value.restartAfterCrash, `${path}.restartAfterCrash`, issues)
  integerField(value.restartDelaySeconds, `${path}.restartDelaySeconds`, issues, 5, 300)
  booleanField(value.startWithWallet, `${path}.startWithWallet`, issues)
  booleanField(value.keepRunningAfterWalletClose, `${path}.keepRunningAfterWalletClose`, issues)
  booleanField(value.pauseOnBattery, `${path}.pauseOnBattery`, issues)
  booleanField(value.pauseForFullscreen, `${path}.pauseForFullscreen`, issues)
  booleanField(value.idleOnly, `${path}.idleOnly`, issues)
  integerField(value.idleDelayMinutes, `${path}.idleDelayMinutes`, issues, 1, 240)
}

export class MiningConfigValidationError extends Error {
  constructor(readonly issues: ValidationIssue[]) {
    super(`Mining job config is invalid (${issues.length} issue${issues.length === 1 ? '' : 's'})`)
    this.name = 'MiningConfigValidationError'
  }
}

export const validateMiningJob = (input: unknown): ValidationIssue[] => {
  const issues: ValidationIssue[] = []
  if (!isRecord(input)) return [{ path: '$', message: 'Expected an object' }]
  checkKeys(input, JOB_KEYS, '$', issues)

  if (input.schemaVersion !== MINING_JOB_SCHEMA_VERSION) add(issues, '$.schemaVersion', `Expected ${MINING_JOB_SCHEMA_VERSION}`)
  const id = stringField(input.id, '$.id', issues, 1, 64)
  if (id && !ID_PATTERN.test(id)) add(issues, '$.id', 'Invalid job identifier')
  stringField(input.name, '$.name', issues, 1, 80)
  const coinId = stringField(input.coinId, '$.coinId', issues, 1, 64)
  if (coinId && !ID_PATTERN.test(coinId)) add(issues, '$.coinId', 'Invalid coin identifier')
  stringField(input.network, '$.network', issues, 1, 80)
  const algorithm = stringField(input.algorithm, '$.algorithm', issues, 1, 64)
  if (algorithm && !ALGORITHM_PATTERN.test(algorithm)) add(issues, '$.algorithm', 'Invalid algorithm identifier')
  const payoutAddress = stringField(input.payoutAddress, '$.payoutAddress', issues, 8, 320)
  if (payoutAddress && /\s/.test(payoutAddress)) add(issues, '$.payoutAddress', 'Whitespace is not allowed in an address')
  const workerName = stringField(input.workerName, '$.workerName', issues, 1, 32)
  if (workerName && !WORKER_PATTERN.test(workerName)) add(issues, '$.workerName', 'Invalid worker name')

  if (!isRecord(input.miner)) add(issues, '$.miner', 'Expected an object')
  else {
    checkKeys(input.miner, MINER_KEYS, '$.miner', issues)
    for (const key of MINER_KEYS) {
      const value = stringField(input.miner[key], `$.miner.${key}`, issues, 1, 64)
      if (value && !ID_PATTERN.test(value)) add(issues, `$.miner.${key}`, 'Invalid identifier or version')
    }
  }

  if (typeof input.profile !== 'string' || !ALLOWED_PROFILES.has(input.profile)) add(issues, '$.profile', 'Invalid configuration profile')
  const configFile = stringField(input.moduleConfigFile, '$.moduleConfigFile', issues, 10, 64)
  if (configFile && !CONFIG_FILE_PATTERN.test(configFile)) add(issues, '$.moduleConfigFile', 'Expected a safe *.job.json filename')

  if (!Array.isArray(input.pools) || input.pools.length < 1 || input.pools.length > 8) add(issues, '$.pools', 'Configure 1-8 pools')
  else {
    input.pools.forEach((pool, index) => validatePool(pool, index, issues))
    const priorities = input.pools.map((pool) => isRecord(pool) ? pool.priority : undefined)
    if (new Set(priorities).size !== priorities.length) add(issues, '$.pools', 'Pool priorities must be unique')
  }

  validateDevices(input.devices, issues)
  validateApi(input.api, issues)

  if (!isRecord(input.options)) add(issues, '$.options', 'Expected an object')
  else {
    const entries = Object.entries(input.options)
    if (entries.length > 64) add(issues, '$.options', 'At most 64 miner options are allowed')
    for (const [key, value] of entries) {
      if (!OPTION_KEY_PATTERN.test(key)) add(issues, `$.options.${key}`, 'Invalid option key')
      if (/(?:password|passwd|secret|private|token|seed|key)/i.test(key)) add(issues, `$.options.${key}`, 'Secrets must use a secret reference, not an option value')
      if (!['string', 'number', 'boolean'].includes(typeof value)) add(issues, `$.options.${key}`, 'Expected string, number, or boolean')
      if (typeof value === 'string' && (/\p{Cc}/u.test(value) || value.length > 512)) add(issues, `$.options.${key}`, 'Invalid option string')
      if (typeof value === 'number' && !Number.isFinite(value)) add(issues, `$.options.${key}`, 'Expected a finite number')
    }
  }

  validateRuntime(input.runtime, issues)
  return issues
}

export const parseMiningJob = (input: unknown): MiningJobConfig => {
  const issues = validateMiningJob(input)
  if (issues.length > 0) throw new MiningConfigValidationError(issues)
  return input as MiningJobConfig
}
