import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { MiningJobConfig } from '../types.js'
import { parseMiningJob } from '../config/validate.js'
import { resolveInside } from '../security/pathPolicy.js'

const jobDirectory = (storageRoot: string, jobId: string) => {
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(jobId)) throw new Error('Invalid job identifier')
  return resolveInside(storageRoot, `jobs/${jobId}`, 'job directory')
}

export const saveMiningJob = async (storageRoot: string, input: unknown): Promise<MiningJobConfig> => {
  const job = parseMiningJob(input)
  const directory = jobDirectory(storageRoot, job.id)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const destination = resolveInside(directory, job.moduleConfigFile, 'job config file')
  const temporary = `${destination}.${randomUUID()}.tmp`
  await writeFile(temporary, `${JSON.stringify(job, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  await rename(temporary, destination)
  return job
}

export const loadMiningJob = async (storageRoot: string, jobId: string, filename: string): Promise<MiningJobConfig> => {
  const directory = jobDirectory(storageRoot, jobId)
  const source = resolveInside(directory, filename, 'job config file')
  const text = await readFile(source, 'utf8')
  return parseMiningJob(JSON.parse(text) as unknown)
}

export const removeMiningJob = async (storageRoot: string, jobId: string) => {
  const directory = jobDirectory(storageRoot, jobId)
  if (path.resolve(directory) === path.resolve(storageRoot)) throw new Error('Refusing to remove the storage root')
  await rm(directory, { recursive: true, force: true })
}
