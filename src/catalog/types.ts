import type { HostPlatform } from '../types.js'

export type MiningHardware = 'cpu' | 'gpu' | 'amd' | 'nvidia' | 'intel' | 'asic'

export type MinerArtifact = {
  platform: HostPlatform
  url: string
  sha256: string
  size: number
  archive: 'zip' | 'tar.gz'
}

export type MinerCatalogRelease = {
  version: string
  adapterVersion: string
  channel: 'stable' | 'beta'
  publishedAt: string
  sourceUrl?: string
  license: string
  developerFeePercent: number
  developerFeeByAlgorithm?: Record<string, number>
  algorithms: string[]
  artifacts: MinerArtifact[]
}

export type MinerCatalogEntry = {
  id: string
  displayName: string
  publisher: string
  hardware: MiningHardware[]
  secureLocalApi: boolean
  sourceUrl: string
  updates: {
    provider: 'github-release' | 'github-readme'
    repository: string
    readmePath?: string
    assets: Partial<Record<HostPlatform, {
      nameTemplate: string
      archive: 'zip' | 'tar.gz'
    }>>
  }
  releases: MinerCatalogRelease[]
}

export type MiningCoinCatalogEntry = {
  id: string
  name: string
  ticker: string
  algorithms: string[]
  algorithmHardware?: Record<string, MiningHardware[]>
  hardware: MiningHardware[]
  localMinerIds: string[]
}

export type PoolCatalogEntry = {
  id: string
  coinId: string
  algorithm: string
  displayName: string
  mode: 'pps' | 'pplns' | 'prop' | 'solo' | 'other'
  region: string
  feePercent: number | null
  minimumPayout?: string
  usernameTemplate?: string
  recommended?: boolean
  requiresPoolAccount?: boolean
  sourceUrl?: string
  endpoints: Array<{
    url: string
    tls: boolean
  }>
}

export type MiningCatalog = {
  schemaVersion: 1
  catalogVersion?: string
  generatedAt: string
  expiresAt?: string
  coins?: MiningCoinCatalogEntry[]
  miners: MinerCatalogEntry[]
  pools: PoolCatalogEntry[]
  poolDirectory?: {
    source: string
    snapshotDate: string
    records: number
    note: string
    entries?: Array<{
      id: string
      coinId: string
      algorithm: string
      displayName: string
      host: string
      source: 'research-directory'
    }>
  }
}

export type SignedMiningCatalog = {
  payload: MiningCatalog
  signature: {
    algorithm: 'ed25519'
    keyId: string
    value: string
  }
}
