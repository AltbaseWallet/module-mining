import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'

const poolApi = 'https://api.altbase.io/api/v1/altbase/mining/status'
const altbaseMainnetId = 746202601
const altbaseGenesisHash = '0xacd80518e16fcc3fc155540b840f07aea20291cdd8d4619b9eba186560dd48f3'
const allowedHosts = new Set(['212.43.147.158', '188.137.235.140', 'altbase.io'])

type Endpoint = { host: string; port: number }
type Pool = { poolStatus: 'paused' | 'ready' | 'unavailable'; endpoint: Endpoint | null }
type MiningState = {
  phase: 'idle' | 'connecting' | 'waiting' | 'mining' | 'failed'
  hashrate: number
  accepted: number
  rejected: number
  cpuThreads: number
  error?: string
}

const idle = (): MiningState => ({ phase: 'idle', hashrate: 0, accepted: 0, rejected: 0, cpuThreads: 0 })

export function stratumEndpoint(value: unknown): Endpoint | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'stratum+tcp:' || url.username || url.password || url.search || url.hash
      || (url.pathname !== '' && url.pathname !== '/')
      || (!allowedHosts.has(url.hostname) && !url.hostname.endsWith('.altbase.io'))) return null
    const port = Number(url.port)
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return null
    return { host: url.hostname, port }
  } catch {
    return null
  }
}

export function createAltbaseCpuMiner({
  fetchPool = fetch,
  availableThreads = availableParallelism,
  spawn = (options: Endpoint & { address: string; cpuThreads: number }) =>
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
        const pool = await reply.json()
        if (!pool || typeof pool !== 'object' || !('coin' in pool) || pool.coin !== 'altbase'
          || !('chainId' in pool) || pool.chainId !== altbaseMainnetId
          || !('genesisHash' in pool) || pool.genesisHash !== altbaseGenesisHash) throw Error('Pool network mismatch')
        const endpoints = 'stratum' in pool && Array.isArray(pool.stratum) ? pool.stratum : []
        const endpoint = endpoints.map(stratumEndpoint).find(Boolean) ?? null
        const paused = 'status' in pool && pool.status === 'paused'
        return { poolStatus: paused ? 'paused' : endpoint ? 'ready' : 'unavailable', endpoint }
      } catch {
        return { poolStatus: 'unavailable', endpoint: null }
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
      const { poolStatus } = await loadPool()
      return { ...state, poolStatus, maxCpuThreads: maxCpuThreads() }
    },
    async start(input: unknown) {
      // Released wallets forward the second argument unchanged. Older clients
      // send just the address, while this module passes the CPU setting with it.
      const request = typeof input === 'object' && input !== null ? input as Record<string, unknown> : { address: input }
      const { address, cpuThreads = 1 } = request
      if (typeof address !== 'string' || !/^0x00[0-7][a-f0-9]{37}$/i.test(address)) throw Error('Invalid ALTB payout address')
      const maximum = maxCpuThreads()
      if (typeof cpuThreads !== 'number' || !Number.isInteger(cpuThreads) || cpuThreads < 1 || cpuThreads > maximum) {
        throw Error(`Choose between 1 and ${maximum} logical CPU threads`)
      }
      if (worker || checking || stopping) throw Error('Altbase CPU miner is busy')
      const expected = epoch
      checking = true
      try {
        const { poolStatus, endpoint } = await loadPool()
        if (expected !== epoch) throw Error('Wallet session changed')
        if (poolStatus !== 'ready' || !endpoint) throw Error('Altbase SHA-256 pool is unavailable')
        const running = spawn({ ...endpoint, address, cpuThreads })
        state = { ...idle(), phase: 'connecting', cpuThreads }
        worker = running
        running.on('message', data => {
          if (worker === running) state = { ...data, cpuThreads }
        })
        running.on('error', () => {
          if (worker === running) state = { ...state, phase: 'failed', hashrate: 0, error: 'Altbase CPU worker failed' }
        })
        running.on('exit', () => {
          if (worker !== running) return
          worker = null
          if (state.phase !== 'failed') state = { ...state, phase: 'failed', hashrate: 0, error: 'Altbase CPU worker stopped' }
        })
        return { ...state, poolStatus, maxCpuThreads: maximum }
      } finally {
        checking = false
      }
    },
  }
}
