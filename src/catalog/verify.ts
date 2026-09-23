import { createHash, createPublicKey, verify } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import type { KeyObject } from 'node:crypto'
import type { MiningCatalog, MiningHardware, SignedMiningCatalog } from './types.js'

const SHA256_PATTERN = /^[a-f0-9]{64}$/
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,95}$/
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/
const ALGORITHM_PATTERN = /^[a-z0-9][a-z0-9._/-]{0,63}$/
const HARDWARE = new Set<MiningHardware>(['cpu', 'gpu', 'amd', 'nvidia', 'intel', 'asic'])
const POOL_PROTOCOLS = new Set(['stratum+tcp:', 'stratum+ssl:', 'wss:', 'grpc:'])
const GITHUB_REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/
const ASSET_TEMPLATE_PATTERN = /^[A-Za-z0-9._{}+-]{1,180}$/

const canonicalize = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`
}

const parseDate = (value: string, label: string) => {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) throw new Error(`${label} must be an ISO date`)
  return timestamp
}

const assertText = (value: unknown, label: string, maximum = 512) => {
  if (typeof value !== 'string' || value.length < 1 || value.length > maximum || /\p{Cc}/u.test(value)) {
    throw new Error(`${label} is invalid`)
  }
  return value
}

const assertHttpsUrl = (value: unknown, label: string) => {
  const url = new URL(assertText(value, label))
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`${label} must use credential-free HTTPS`)
  return url
}

const assertAlgorithms = (value: unknown, label: string) => {
  if (!Array.isArray(value) || value.length === 0 || value.length > 64) throw new Error(`${label} is invalid`)
  const algorithms = value.map((entry) => assertText(entry, label, 64))
  if (algorithms.some((entry) => !ALGORITHM_PATTERN.test(entry)) || new Set(algorithms).size !== algorithms.length) {
    throw new Error(`${label} is invalid`)
  }
  return algorithms
}

const assertHardware = (value: unknown, label: string) => {
  if (!Array.isArray(value) || value.length === 0 || value.length > HARDWARE.size) throw new Error(`${label} is invalid`)
  const hardware = value.map((entry) => assertText(entry, label, 16) as MiningHardware)
  if (hardware.some((entry) => !HARDWARE.has(entry)) || new Set(hardware).size !== hardware.length) {
    throw new Error(`${label} is invalid`)
  }
  return hardware
}

const assertUsernameTemplate = (value: unknown, label: string) => {
  const template = assertText(value, label, 320)
  const remainder = template.replaceAll('{wallet}', '').replaceAll('{worker}', '')
  if (/[{}]/.test(remainder)) throw new Error(`${label} contains an unsupported placeholder`)
  return template
}

export const validateCatalogShape = (
  catalog: MiningCatalog,
  now = Date.now(),
  options: { requireExpiry?: boolean; requireCoins?: boolean } = { requireExpiry: true },
) => {
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) throw new Error('Mining catalog must be an object')
  if (catalog.schemaVersion !== 1) throw new Error('Unsupported mining catalog schema')
  const generatedAt = parseDate(catalog.generatedAt, 'generatedAt')
  if (generatedAt > now + 5 * 60_000) throw new Error('Mining catalog was generated in the future')
  if (options.requireExpiry !== false) {
    if (!catalog.expiresAt) throw new Error('Mining catalog expiry is missing')
    const expiresAt = parseDate(catalog.expiresAt, 'expiresAt')
    if (expiresAt <= now) throw new Error('Mining catalog has expired')
    if (expiresAt - generatedAt > 14 * 24 * 60 * 60_000) throw new Error('Mining catalog validity window is too long')
  } else if (catalog.expiresAt) {
    const expiresAt = parseDate(catalog.expiresAt, 'expiresAt')
    if (expiresAt <= generatedAt) throw new Error('Mining catalog expiry must follow its generation date')
  }
  if (!Array.isArray(catalog.miners) || !Array.isArray(catalog.pools)) throw new Error('Mining catalog arrays are missing')
  if (options.requireCoins && (!Array.isArray(catalog.coins) || catalog.coins.length === 0)) throw new Error('Mining coin catalog is missing')

  const minerIds = new Set<string>()
  for (const miner of catalog.miners) {
    if (!ID_PATTERN.test(miner.id)) throw new Error(`Invalid miner id: ${miner.id}`)
    if (minerIds.has(miner.id)) throw new Error(`Duplicate miner id: ${miner.id}`)
    minerIds.add(miner.id)
    assertText(miner.displayName, `Display name for ${miner.id}`, 80)
    assertText(miner.publisher, `Publisher for ${miner.id}`, 80)
    assertHardware(miner.hardware, `Hardware list for ${miner.id}`)
    if (typeof miner.secureLocalApi !== 'boolean') throw new Error(`Invalid API security flag for ${miner.id}`)
    assertHttpsUrl(miner.sourceUrl, `Source URL for ${miner.id}`)
    if (!miner.updates || !['github-release', 'github-readme'].includes(miner.updates.provider)) {
      throw new Error(`Invalid update provider for ${miner.id}`)
    }
    if (!GITHUB_REPOSITORY_PATTERN.test(miner.updates.repository)) throw new Error(`Invalid GitHub repository for ${miner.id}`)
    if (miner.sourceUrl !== `https://github.com/${miner.updates.repository}`) throw new Error(`Miner source and update repository differ for ${miner.id}`)
    if (miner.updates.provider === 'github-readme') {
      if (!miner.updates.readmePath || !/^[A-Za-z0-9._/-]{1,180}$/.test(miner.updates.readmePath) || miner.updates.readmePath.split('/').some((part) => !part || part === '.' || part === '..')) {
        throw new Error(`Invalid update README path for ${miner.id}`)
      }
    } else if (miner.updates.readmePath !== undefined) {
      throw new Error(`Unexpected update README path for ${miner.id}`)
    }
    const updateAssets = Object.entries(miner.updates.assets || {})
    if (updateAssets.length === 0) throw new Error(`Update assets are missing for ${miner.id}`)
    for (const [platform, asset] of updateAssets) {
      if (!['windows-x64', 'linux-x64', 'macos-x64', 'macos-arm64'].includes(platform)) throw new Error(`Invalid update platform for ${miner.id}`)
      const placeholders = asset?.nameTemplate.match(/\{version(?:-dashes)?\}/g) || []
      if (!asset || !ASSET_TEMPLATE_PATTERN.test(asset.nameTemplate) || placeholders.length !== 1) {
        throw new Error(`Invalid update asset template for ${miner.id}/${platform}`)
      }
      if (asset.archive !== 'zip' && asset.archive !== 'tar.gz') throw new Error(`Invalid update archive for ${miner.id}/${platform}`)
    }
    if (!Array.isArray(miner.releases) || !miner.releases.length || miner.releases.length > 32) throw new Error(`Miner ${miner.id} has no releases`)
    const releaseVersions = new Set<string>()
    for (const release of miner.releases) {
      if (!VERSION_PATTERN.test(release.version) || releaseVersions.has(release.version)) throw new Error(`Invalid or duplicate release version for ${miner.id}`)
      releaseVersions.add(release.version)
      if (!VERSION_PATTERN.test(release.adapterVersion)) throw new Error(`Invalid adapter version for ${miner.id}`)
      if (release.channel !== 'stable' && release.channel !== 'beta') throw new Error(`Invalid release channel for ${miner.id}`)
      parseDate(release.publishedAt, `Published date for ${miner.id}`)
      if (release.sourceUrl) assertHttpsUrl(release.sourceUrl, `Release source URL for ${miner.id}`)
      assertText(release.license, `License for ${miner.id}`, 120)
      if (!Number.isFinite(release.developerFeePercent) || release.developerFeePercent < 0 || release.developerFeePercent > 100) {
        throw new Error(`Invalid developer fee for ${miner.id}`)
      }
      assertAlgorithms(release.algorithms, `Algorithms for ${miner.id}`)
      if (release.developerFeeByAlgorithm !== undefined) {
        if (!release.developerFeeByAlgorithm || typeof release.developerFeeByAlgorithm !== 'object' || Array.isArray(release.developerFeeByAlgorithm)) throw new Error(`Invalid algorithm fees for ${miner.id}`)
        for (const [algorithm, fee] of Object.entries(release.developerFeeByAlgorithm)) {
          if (!release.algorithms.includes(algorithm) || !Number.isFinite(fee) || fee < 0 || fee > 100) throw new Error(`Invalid algorithm fee for ${miner.id}/${algorithm}`)
        }
      }
      if (!Array.isArray(release.artifacts) || release.artifacts.length === 0) throw new Error(`Release artifacts are missing for ${miner.id}`)
      const platforms = new Set<string>()
      for (const artifact of release.artifacts) {
        if (!['windows-x64', 'linux-x64', 'macos-x64', 'macos-arm64'].includes(artifact.platform) || platforms.has(artifact.platform)) {
          throw new Error(`Invalid or duplicate artifact platform for ${miner.id}`)
        }
        platforms.add(artifact.platform)
        assertHttpsUrl(artifact.url, `Artifact URL for ${miner.id}`)
        if (!SHA256_PATTERN.test(artifact.sha256)) throw new Error(`Invalid artifact SHA-256 for ${miner.id}`)
        if (!Number.isSafeInteger(artifact.size) || artifact.size <= 0 || artifact.size > 2_000_000_000) {
          throw new Error(`Invalid artifact size for ${miner.id}`)
        }
        if (artifact.archive !== 'zip' && artifact.archive !== 'tar.gz') throw new Error(`Invalid archive format for ${miner.id}`)
      }
    }
  }

  const coinIds = new Set<string>()
  const coinAlgorithms = new Map<string, Set<string>>()
  for (const coin of catalog.coins || []) {
    if (!ID_PATTERN.test(coin.id) || coinIds.has(coin.id)) throw new Error(`Invalid or duplicate coin id: ${coin.id}`)
    coinIds.add(coin.id)
    assertText(coin.name, `Coin name for ${coin.id}`, 80)
    assertText(coin.ticker, `Coin ticker for ${coin.id}`, 16)
    const algorithms = assertAlgorithms(coin.algorithms, `Algorithms for ${coin.id}`)
    coinAlgorithms.set(coin.id, new Set(algorithms))
    const hardware = new Set(assertHardware(coin.hardware, `Hardware list for ${coin.id}`))
    if (!Array.isArray(coin.localMinerIds) || new Set(coin.localMinerIds).size !== coin.localMinerIds.length) {
      throw new Error(`Invalid local miner list for ${coin.id}`)
    }
    for (const minerId of coin.localMinerIds) if (!minerIds.has(minerId)) throw new Error(`Unknown miner ${minerId} for ${coin.id}`)
    if (coin.algorithmHardware) {
      for (const [algorithm, values] of Object.entries(coin.algorithmHardware)) {
        if (!algorithms.includes(algorithm)) throw new Error(`Unknown algorithm hardware mapping for ${coin.id}`)
        for (const entry of assertHardware(values, `Algorithm hardware for ${coin.id}/${algorithm}`)) {
          if (!hardware.has(entry)) throw new Error(`Algorithm hardware is outside the coin hardware list for ${coin.id}`)
        }
      }
    }
  }

  const poolIds = new Set<string>()
  for (const pool of catalog.pools) {
    if (!ID_PATTERN.test(pool.id)) throw new Error(`Invalid pool id: ${pool.id}`)
    if (poolIds.has(pool.id)) throw new Error(`Duplicate pool id: ${pool.id}`)
    poolIds.add(pool.id)
    if (!ID_PATTERN.test(pool.coinId)) throw new Error(`Invalid pool coin id for ${pool.id}`)
    if (coinIds.size > 0 && !coinIds.has(pool.coinId)) throw new Error(`Unknown pool coin for ${pool.id}`)
    if (!ALGORITHM_PATTERN.test(pool.algorithm)) throw new Error(`Invalid pool algorithm for ${pool.id}`)
    if (coinAlgorithms.has(pool.coinId) && !coinAlgorithms.get(pool.coinId)!.has(pool.algorithm)) throw new Error(`Pool algorithm is not listed for ${pool.coinId}`)
    assertText(pool.displayName, `Pool display name for ${pool.id}`, 80)
    if (!['pps', 'pplns', 'prop', 'solo', 'other'].includes(pool.mode)) throw new Error(`Invalid pool mode for ${pool.id}`)
    assertText(pool.region, `Pool region for ${pool.id}`, 32)
    if (pool.feePercent !== null && (!Number.isFinite(pool.feePercent) || pool.feePercent < 0 || pool.feePercent > 100)) {
      throw new Error(`Invalid pool fee for ${pool.id}`)
    }
    if (pool.minimumPayout !== undefined) assertText(pool.minimumPayout, `Minimum payout for ${pool.id}`, 80)
    if (pool.usernameTemplate !== undefined) assertUsernameTemplate(pool.usernameTemplate, `Username template for ${pool.id}`)
    if (pool.recommended !== undefined && typeof pool.recommended !== 'boolean') throw new Error(`Invalid recommendation for ${pool.id}`)
    if (pool.requiresPoolAccount !== undefined && typeof pool.requiresPoolAccount !== 'boolean') throw new Error(`Invalid account requirement for ${pool.id}`)
    if (pool.sourceUrl !== undefined) assertHttpsUrl(pool.sourceUrl, `Pool source URL for ${pool.id}`)
    if (!Array.isArray(pool.endpoints) || pool.endpoints.length === 0 || pool.endpoints.length > 16) throw new Error(`Pool endpoints are missing for ${pool.id}`)
    const endpointUrls = new Set<string>()
    for (const endpoint of pool.endpoints) {
      const url = new URL(endpoint.url)
      if (!POOL_PROTOCOLS.has(url.protocol)) throw new Error(`Unsupported pool endpoint protocol for ${pool.id}`)
      if (url.username || url.password) throw new Error(`Pool endpoint contains credentials for ${pool.id}`)
      if (!url.hostname || (url.protocol !== 'wss:' && !url.port)) throw new Error(`Pool endpoint is incomplete for ${pool.id}`)
      if (url.protocol !== 'wss:' && url.pathname !== '' && url.pathname !== '/') throw new Error(`Stratum endpoint contains a path for ${pool.id}`)
      const secure = url.protocol === 'stratum+ssl:' || url.protocol === 'wss:'
      if (endpoint.tls !== secure) throw new Error(`Pool TLS flag does not match its protocol for ${pool.id}`)
      if (endpointUrls.has(url.href)) throw new Error(`Duplicate pool endpoint for ${pool.id}`)
      endpointUrls.add(url.href)
    }
  }
}

export const validateBundledCatalogShape = (catalog: MiningCatalog, now = Date.now()) => {
  validateCatalogShape(catalog, now, { requireExpiry: false, requireCoins: true })
  if (!catalog.catalogVersion || !/^\d{4}\.\d{2}\.\d{2}\.\d+$/.test(catalog.catalogVersion)) {
    throw new Error('Bundled mining catalog version is invalid')
  }
  return catalog
}

export const verifySignedCatalog = (
  envelope: SignedMiningCatalog,
  publicKey: string | Buffer | KeyObject,
  expectedKeyId: string,
  now = Date.now(),
): MiningCatalog => {
  if (envelope.signature.algorithm !== 'ed25519') throw new Error('Unsupported mining catalog signature algorithm')
  if (envelope.signature.keyId !== expectedKeyId) throw new Error('Unexpected mining catalog signing key')
  const signature = Buffer.from(envelope.signature.value, 'base64')
  if (signature.length !== 64) throw new Error('Invalid Ed25519 signature length')
  const key = typeof publicKey === 'string' || Buffer.isBuffer(publicKey) ? createPublicKey(publicKey) : publicKey
  const payload = Buffer.from(canonicalize(envelope.payload), 'utf8')
  if (!verify(null, payload, key, signature)) throw new Error('Mining catalog signature verification failed')
  validateCatalogShape(envelope.payload, now)
  return envelope.payload
}

export const sha256File = async (filename: string): Promise<string> => {
  const hash = createHash('sha256')
  await new Promise<void>((resolve, reject) => {
    const input = createReadStream(filename)
    input.on('data', (chunk) => hash.update(chunk))
    input.on('error', reject)
    input.on('end', resolve)
  })
  return hash.digest('hex')
}

export const verifyArtifactFile = async (filename: string, expectedSize: number, expectedSha256: string) => {
  if (!SHA256_PATTERN.test(expectedSha256)) throw new Error('Expected artifact SHA-256 is invalid')
  const metadata = await lstat(filename)
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size !== expectedSize) throw new Error('Downloaded artifact size does not match the catalog')
  const actual = await sha256File(filename)
  if (actual !== expectedSha256) throw new Error('Downloaded artifact SHA-256 does not match the catalog')
}

export { canonicalize as canonicalizeCatalog }
