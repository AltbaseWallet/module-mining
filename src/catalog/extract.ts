import { createHash } from 'node:crypto'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync, inflateRawSync } from 'node:zlib'
import type { MinerArtifact } from './types.js'
import { resolveInside } from '../security/pathPolicy.js'

type ArchiveEntry = {
  name: string
  directory: boolean
  mode: number
  content: Buffer
}

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024
const MAX_EXTRACTED_BYTES = 2 * 1024 * 1024 * 1024
const MAX_FILES = 20_000

const normalizeEntryName = (input: string) => {
  const normalized = input.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/$/, '')
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) throw new Error('Archive contains an unsafe path')
  if (normalized.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('Archive path leaves the destination')
  return normalized
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1)
  return value >>> 0
})

const crc32 = (value: Buffer) => {
  let crc = 0xffffffff
  for (const byte of value) crc = (crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)) >>> 0
  return (crc ^ 0xffffffff) >>> 0
}

const findEndOfCentralDirectory = (archive: Buffer) => {
  const minimum = Math.max(0, archive.length - 65_557)
  for (let offset = archive.length - 22; offset >= minimum; offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) return offset
  }
  throw new Error('ZIP central directory was not found')
}

const readZipEntries = (archive: Buffer): ArchiveEntry[] => {
  const eocd = findEndOfCentralDirectory(archive)
  const disk = archive.readUInt16LE(eocd + 4)
  const centralDisk = archive.readUInt16LE(eocd + 6)
  const diskEntries = archive.readUInt16LE(eocd + 8)
  const totalEntries = archive.readUInt16LE(eocd + 10)
  const centralSize = archive.readUInt32LE(eocd + 12)
  const centralOffset = archive.readUInt32LE(eocd + 16)
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries) throw new Error('Multi-disk ZIP archives are not supported')
  if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) throw new Error('Zip64 archives are not supported')
  if (totalEntries > MAX_FILES || centralOffset + centralSize > archive.length) throw new Error('ZIP directory is invalid')

  const entries: ArchiveEntry[] = []
  const names = new Set<string>()
  let offset = centralOffset
  let extractedBytes = 0
  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > archive.length || archive.readUInt32LE(offset) !== 0x02014b50) throw new Error('ZIP entry is invalid')
    const flags = archive.readUInt16LE(offset + 8)
    const method = archive.readUInt16LE(offset + 10)
    const expectedCrc = archive.readUInt32LE(offset + 16)
    const compressedSize = archive.readUInt32LE(offset + 20)
    const uncompressedSize = archive.readUInt32LE(offset + 24)
    const nameLength = archive.readUInt16LE(offset + 28)
    const extraLength = archive.readUInt16LE(offset + 30)
    const commentLength = archive.readUInt16LE(offset + 32)
    const externalAttributes = archive.readUInt32LE(offset + 38)
    const localOffset = archive.readUInt32LE(offset + 42)
    if ((flags & 0x1) !== 0) throw new Error('Encrypted ZIP entries are not supported')
    if (![0, 8].includes(method)) throw new Error(`Unsupported ZIP compression method: ${method}`)
    const rawName = archive.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    const directory = rawName.endsWith('/')
    const name = normalizeEntryName(rawName)
    if (names.has(name)) throw new Error(`ZIP contains a duplicate path: ${name}`)
    names.add(name)
    const unixMode = externalAttributes >>> 16
    if ((unixMode & 0o170000) === 0o120000) throw new Error('ZIP symlinks are forbidden')
    if (localOffset + 30 > archive.length || archive.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('ZIP local entry is invalid')
    const localNameLength = archive.readUInt16LE(localOffset + 26)
    const localExtraLength = archive.readUInt16LE(localOffset + 28)
    const localName = archive.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString('utf8')
    if (normalizeEntryName(localName) !== name) throw new Error(`ZIP local path does not match its central directory entry: ${name}`)
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength
    if (dataOffset + compressedSize > archive.length) throw new Error('ZIP entry exceeds archive bounds')
    let content = Buffer.alloc(0)
    if (!directory) {
      const compressed = archive.subarray(dataOffset, dataOffset + compressedSize)
      content = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: uncompressedSize })
      if (content.length !== uncompressedSize || crc32(content) !== expectedCrc) throw new Error(`ZIP integrity check failed for ${name}`)
      extractedBytes += content.length
      if (extractedBytes > MAX_EXTRACTED_BYTES) throw new Error('Archive expands beyond the allowed size')
    }
    entries.push({ name, directory, mode: unixMode & 0o777, content })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

const tarText = (buffer: Buffer, offset: number, length: number) => buffer.subarray(offset, offset + length).toString('utf8').replace(/\0.*$/, '').trim()

const tarNumber = (buffer: Buffer, offset: number, length: number) => {
  const text = tarText(buffer, offset, length)
  if (!text) return 0
  if (!/^[0-7]+$/.test(text)) throw new Error('TAR contains an invalid numeric field')
  return Number.parseInt(text, 8)
}

const verifyTarHeader = (header: Buffer) => {
  const expected = tarNumber(header, 148, 8)
  let actual = 0
  for (let index = 0; index < 512; index += 1) actual += index >= 148 && index < 156 ? 0x20 : header[index]!
  if (actual !== expected) throw new Error('TAR header checksum is invalid')
}

const readTarGzEntries = (archive: Buffer): ArchiveEntry[] => {
  const tar = gunzipSync(archive, { maxOutputLength: MAX_EXTRACTED_BYTES })
  const entries: ArchiveEntry[] = []
  let offset = 0
  let longName = ''
  const names = new Set<string>()
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    verifyTarHeader(header)
    const size = tarNumber(header, 124, 12)
    const type = String.fromCharCode(header[156] || 0)
    const prefix = tarText(header, 345, 155)
    const shortName = tarText(header, 0, 100)
    const rawName = longName || [prefix, shortName].filter(Boolean).join('/')
    const dataOffset = offset + 512
    if (!Number.isSafeInteger(size) || size < 0 || dataOffset + size > tar.length) throw new Error('TAR entry exceeds archive bounds')
    if (type === 'L') {
      longName = tar.subarray(dataOffset, dataOffset + size).toString('utf8').replace(/\0.*$/, '')
    } else if (type === 'x' || type === 'g') {
      longName = ''
    } else {
      if (type === '1' || type === '2') throw new Error('TAR links are forbidden')
      if (!['\0', '0', '5'].includes(type)) throw new Error(`Unsupported TAR entry type: ${type}`)
      const directory = type === '5' || rawName.endsWith('/')
      const name = normalizeEntryName(rawName)
      if (names.has(name)) throw new Error(`TAR contains a duplicate path: ${name}`)
      names.add(name)
      const content = directory ? Buffer.alloc(0) : Buffer.from(tar.subarray(dataOffset, dataOffset + size))
      entries.push({ name, directory, mode: tarNumber(header, 100, 8) & 0o777, content })
      if (entries.length > MAX_FILES) throw new Error('Archive contains too many files')
      longName = ''
    }
    offset = dataOffset + Math.ceil(size / 512) * 512
  }
  return entries
}

const stripSharedRoot = (entries: ArchiveEntry[]) => {
  const fileEntries = entries.filter((entry) => !entry.directory)
  const roots = new Set(fileEntries.map((entry) => entry.name.split('/')[0]))
  const strip = roots.size === 1 && fileEntries.every((entry) => entry.name.includes('/')) ? 1 : 0
  return entries.flatMap((entry) => {
    const parts = entry.name.split('/').slice(strip)
    if (parts.length === 0) return []
    return [{ ...entry, name: parts.join('/') }]
  })
}

export const extractMinerArchive = async (archivePath: string, destination: string, format: MinerArtifact['archive']) => {
  const archive = await readFile(archivePath)
  if (archive.length === 0 || archive.length > MAX_ARCHIVE_BYTES) throw new Error('Miner archive size is outside the allowed range')
  const entries = stripSharedRoot(format === 'zip' ? readZipEntries(archive) : readTarGzEntries(archive))
  if (!entries.some((entry) => !entry.directory)) throw new Error('Miner archive contains no files')
  await mkdir(destination, { recursive: true, mode: 0o700 })
  for (const entry of entries) {
    const output = resolveInside(destination, entry.name, 'archive entry')
    if (entry.directory) {
      await mkdir(output, { recursive: true, mode: 0o700 })
      continue
    }
    await mkdir(path.dirname(output), { recursive: true, mode: 0o700 })
    await writeFile(output, entry.content, { flag: 'wx', mode: entry.mode || 0o600 })
    if (process.platform !== 'win32' && (entry.mode & 0o111) !== 0) await chmod(output, entry.mode)
  }
  return {
    files: entries.filter((entry) => !entry.directory).length,
    bytes: entries.reduce((total, entry) => total + entry.content.length, 0),
    archiveSha256: createHash('sha256').update(archive).digest('hex'),
  }
}
