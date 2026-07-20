import { createWriteStream } from 'node:fs'
import { lstat, mkdir, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { MinerArtifact } from './types.js'
import { verifyArtifactFile } from './verify.js'

export type ArtifactDownloadProgress = {
  received: number
  total: number
  resumed: boolean
}

const existingSize = async (filename: string) => {
  try {
    const metadata = await lstat(filename)
    if (metadata.isSymbolicLink() || !metadata.isFile()) throw new Error('Artifact cache entry must be a regular file')
    return metadata.size
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0
    throw error
  }
}

const contentRangeStart = (header: string | null) => {
  const match = header?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/)
  return match ? Number(match[1]) : undefined
}

export const downloadVerifiedArtifact = async (
  artifact: MinerArtifact,
  destination: string,
  options: {
    signal?: AbortSignal
    onProgress?: (progress: ArtifactDownloadProgress) => void
  } = {},
): Promise<string> => {
  const source = new URL(artifact.url)
  if (source.protocol !== 'https:') throw new Error('Mining artifacts must be downloaded over HTTPS')
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })

  try {
    await verifyArtifactFile(destination, artifact.size, artifact.sha256)
    options.onProgress?.({ received: artifact.size, total: artifact.size, resumed: true })
    return destination
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      const size = await existingSize(destination)
      if (size > 0) await rm(destination, { force: true })
    }
  }

  const partial = `${destination}.part`
  let offset = await existingSize(partial)
  if (offset > artifact.size) {
    await rm(partial, { force: true })
    offset = 0
  }
  if (offset === artifact.size) {
    try {
      await verifyArtifactFile(partial, artifact.size, artifact.sha256)
      await rename(partial, destination)
      options.onProgress?.({ received: artifact.size, total: artifact.size, resumed: true })
      return destination
    } catch {
      await rm(partial, { force: true })
      offset = 0
    }
  }

  const headers = new Headers()
  if (offset > 0) headers.set('Range', `bytes=${offset}-`)
  const response = await fetch(source, {
    method: 'GET',
    headers,
    redirect: 'follow',
    signal: options.signal,
  })
  if (new URL(response.url).protocol !== 'https:') throw new Error('Artifact redirect left HTTPS')
  if (!response.body) throw new Error('Artifact download returned an empty response')

  let resumed = offset > 0
  if (offset > 0 && response.status === 206) {
    const rangeStart = contentRangeStart(response.headers.get('content-range'))
    if (rangeStart !== offset) throw new Error('Artifact server returned an invalid resume range')
  } else if (response.status === 200) {
    offset = 0
    resumed = false
  } else {
    throw new Error(`Artifact download failed with HTTP ${response.status}`)
  }

  let received = offset
  const body = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream)
  body.on('data', (chunk: Buffer) => {
    received += chunk.length
    if (received > artifact.size) body.destroy(new Error('Artifact download exceeded the signed size'))
    else options.onProgress?.({ received, total: artifact.size, resumed })
  })
  await pipeline(body, createWriteStream(partial, { flags: offset > 0 ? 'a' : 'w', mode: 0o600 }))

  try {
    await verifyArtifactFile(partial, artifact.size, artifact.sha256)
  } catch (error) {
    if (await existingSize(partial) >= artifact.size) await rm(partial, { force: true })
    throw error
  }
  await rename(partial, destination)
  options.onProgress?.({ received: artifact.size, total: artifact.size, resumed })
  return destination
}
