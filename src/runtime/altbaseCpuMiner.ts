import { availableParallelism } from 'node:os'
import { isIP } from 'node:net'
import { Worker } from 'node:worker_threads'

const poolApi = 'https://api.altbase.io/api/v1/altbase/mining/status'
const poolDirectory = 'https://mining.altbase.io/api/pool/v1/connection'
const altbaseMainnetId = 746202601
const altbaseGenesisHash = '0xacd80518e16fcc3fc155540b840f07aea20291cdd8d4619b9eba186560dd48f3'
const allowedHosts = new Set(['212.43.147.158', '188.137.235.140', 'altbase.io'])

type CpuAlgorithm = 'sha256d' | 'scrypt' | 'kawpow'
type Connection = 'official' | 'custom' | 'solo'
type Endpoint = { host: string; port: number; tls?: true }
type OfficialPools = Partial<Record<CpuAlgorithm | 'kawpow', string>>
type Pool = { poolStatus: 'paused' | 'ready' | 'unavailable'; officialPools: OfficialPools }
type WorkerOptions = Endpoint & { address: string; worker: string; password: string; cpuThreads: number; algorithm: CpuAlgorithm }
type MiningState = {
  phase: 'idle' | 'connecting' | 'waiting' | 'mining' | 'failed'
  hashrate: number
  accepted: number
  rejected: number
  cpuThreads: number
  algorithm?: CpuAlgorithm
  connection?: Connection
  endpoint?: string
  error?: string
}

const idle = (): MiningState => ({ phase: 'idle', hashrate: 0, accepted: 0, rejected: 0, cpuThreads: 0 })

export function stratumEndpoint(value: unknown, official = true): Endpoint | null {
  if (typeof value !== 'string' || value.length > 512 || /[\s\\]/u.test(value)) return null
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    const dns = /^[a-z0-9](?:[a-z0-9-]{0,62})(?:\.[a-z0-9](?:[a-z0-9-]{0,62}))*$/i
    if (!['stratum+tcp:', 'stratum+ssl:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
      || (url.pathname !== '' && url.pathname !== '/') || host.length > 253 || (!isIP(host) && !dns.test(host))
      || (official && !allowedHosts.has(host) && !host.endsWith('.altbase.io'))) return null
    const port = Number(url.port)
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return null
    return { host, port, ...(url.protocol === 'stratum+ssl:' ? { tls: true } : {}) }
  } catch {
    return null
  }
}

function endpointUrl(endpoint: Endpoint): string {
  const host = isIP(endpoint.host) === 6 ? `[${endpoint.host}]` : endpoint.host
  return `stratum+${endpoint.tls ? 'ssl' : 'tcp'}://${host}:${endpoint.port}`
}

const firstOfficial = (values: unknown): string | undefined => {
  if (!Array.isArray(values)) return undefined
  for (const value of values) {
    const endpoint = stratumEndpoint(typeof value === 'object' && value !== null ? value.url : value)
    if (endpoint) return endpointUrl(endpoint)
  }
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined

export function createAltbaseCpuMiner({
  fetchPool = fetch,
  availableThreads = availableParallelism,
  spawn = (options: WorkerOptions) =>
    new Worker(new URL('./altbase-cpu-worker.cjs', import.meta.url), { workerData: options }),
} = {}) {
  let worker: Worker | null = null
  let state = idle()
  let epoch = 0
  let checking = false
  let stopping: Promise<number> | null = null
  let availability: Promise<Pool> | undefined
  let requestedAt = 0
  const maxCpuThreads = () => Math.min(1024, Math.max(1, availableThreads()))

  function loadPool(): Promise<Pool> {
    if (availability && Date.now() - requestedAt < 12_000) return availability
    requestedAt = Date.now()
    availability = (async (): Promise<Pool> => {
      try {
        const reply = await fetchPool(poolApi, { signal: AbortSignal.timeout(6000), redirect: 'error' })
        if (!reply.ok) throw Error('Pool response failed')
        const pool = record(await reply.json())
        if (!pool || pool.coin !== 'altbase' || pool.chainId !== altbaseMainnetId
          || pool.genesisHash !== altbaseGenesisHash) throw Error('Pool network mismatch')
        const officialPools: OfficialPools = {}
        const sha256 = firstOfficial(pool.stratum)
        if (sha256) officialPools.sha256d = sha256
        let paused = pool.status === 'paused'
        if (!paused) {
          try {
            const directory = await fetchPool(poolDirectory, { signal: AbortSignal.timeout(6000), redirect: 'error' })
            if (directory.ok) {
              const details = record(await directory.json())
              paused = details?.status === 'paused'
              const algorithms = record(details?.algorithms)
              for (const [algorithm, key] of [['sha256d', 'sha256'], ['scrypt', 'scrypt'], ['kawpow', 'kawpow']] as const) {
                const url = firstOfficial(record(algorithms?.[key])?.stratum)
                if (url) officialPools[algorithm] = url
              }
            }
          } catch {
            // The wallet gateway independently supplies the official SHA-256d endpoint.
          }
        }
        return { poolStatus: paused ? 'paused' : Object.keys(officialPools).length ? 'ready' : 'unavailable', officialPools }
      } catch {
        return { poolStatus: 'unavailable', officialPools: {} }
      }
    })()
    return availability
  }

  return {
    isActive: () => Boolean(worker || checking || stopping),
    stop() {
      epoch++
      const running = worker
      worker = null
      state = { ...state, phase: 'idle', hashrate: 0, cpuThreads: 0, error: undefined }
      if (running) stopping = running.terminate().finally(() => { stopping = null })
      return stopping
    },
    async status() {
      return { ...state, ...await loadPool(), maxCpuThreads: maxCpuThreads() }
    },
    async start(input: unknown) {
      // Released wallets forward the second argument unchanged. Older clients
      // send just the address, while this module passes the CPU setting with it.
      const request = typeof input === 'object' && input !== null ? input as Record<string, unknown> : { address: input }
      const { address, cpuThreads = 1, algorithm = 'sha256d', connection = 'official', worker: workerName = '', password = 'x' } = request
      if (typeof address !== 'string' || !/^0x00[0-7][a-f0-9]{37}$/i.test(address)) throw Error('Invalid ALTB payout address')
      if (algorithm !== 'sha256d' && algorithm !== 'scrypt' && algorithm !== 'kawpow') throw Error('Choose SHA-256d, Scrypt or KawPoW for CPU mining')
      if (connection !== 'official' && connection !== 'custom' && connection !== 'solo') throw Error('Invalid mining connection mode')
      if (typeof workerName !== 'string' || (workerName && !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(workerName))) throw Error('Invalid Stratum worker name')
      if (typeof password !== 'string' || !password || password.length > 128 || /\p{Cc}/u.test(password)) throw Error('Invalid Stratum password')
      const maximum = maxCpuThreads()
      if (typeof cpuThreads !== 'number' || !Number.isInteger(cpuThreads) || cpuThreads < 1 || cpuThreads > maximum) {
        throw Error(`Choose between 1 and ${maximum} logical CPU threads`)
      }
      if (worker || checking || stopping) throw Error('Altbase CPU miner is busy')
      const expected = epoch
      checking = true
      try {
        const pool = connection === 'official' ? await loadPool() : null
        if (expected !== epoch) throw Error('Wallet session changed')
        if (pool && pool.poolStatus !== 'ready') throw Error('The official Altbase pool is unavailable')
        const endpoint = stratumEndpoint(pool ? pool.officialPools[algorithm] : request.endpoint, Boolean(pool))
        if (!endpoint) throw Error(pool ? 'The official pool has no endpoint for this algorithm' : 'Enter a valid Stratum URL for the selected algorithm')
        const running = spawn({ ...endpoint, address, worker: workerName ? `${address}.${workerName}` : address, password, cpuThreads, algorithm })
        const settings: Pick<MiningState, 'algorithm' | 'connection' | 'endpoint' | 'cpuThreads'> = {
          algorithm, connection, endpoint: endpointUrl(endpoint), cpuThreads,
        }
        state = { ...idle(), phase: 'connecting', ...settings }
        worker = running
        running.on('message', data => {
          if (worker === running) state = { ...data, ...settings }
        })
        running.on('error', () => {
          if (worker === running) state = { ...state, phase: 'failed', hashrate: 0, error: 'Altbase CPU worker failed' }
        })
        running.on('exit', () => {
          if (worker !== running) return
          worker = null
          if (state.phase !== 'failed') state = { ...state, phase: 'failed', hashrate: 0, error: 'Altbase CPU worker stopped' }
        })
        return { ...state, poolStatus: pool?.poolStatus ?? 'ready', officialPools: pool?.officialPools ?? {}, maxCpuThreads: maximum }
      } finally {
        checking = false
      }
    },
  }
}
