import { nonsenseAdapter } from './nonsense.js'
import type { MinerAdapter } from '../types.js'
import { qliClientAdapter } from './qliClient.js'
import { rigelAdapter } from './rigel.js'
import { srbminerAdapter } from './srbminer.js'
import { xmrigAdapter } from './xmrig.js'

const adapters: readonly MinerAdapter[] = [nonsenseAdapter, qliClientAdapter, rigelAdapter, srbminerAdapter, xmrigAdapter]
const byId = new Map(adapters.map((adapter) => [adapter.id, adapter]))

export const miningAdapterRegistry = {
  all: () => [...adapters],
  get: (id: string) => byId.get(id),
  require: (id: string) => {
    const adapter = byId.get(id)
    if (!adapter) throw new Error(`Unsupported miner adapter: ${id}`)
    return adapter
  },
}

export { nonsenseAdapter, qliClientAdapter, rigelAdapter, srbminerAdapter, xmrigAdapter }
