import {
  type AdapterOptionSpec,
  type CompiledMiningJob,
  type HostPlatform,
  type MaterializedMiningJob,
  type MinerAdapter,
  type MiningJobConfig,
  type MiningOptionValue,
  type ProcessLaunchSpec,
  type SecretResolver,
  type ValidationIssue,
} from '../types.js'
import { assertJobRelativeFile, assertSafeRelativePath } from '../security/pathPolicy.js'
import { MiningConfigValidationError, parseMiningJob } from './validate.js'

const validateOptionValue = (
  key: string,
  value: MiningOptionValue,
  spec: AdapterOptionSpec,
): ValidationIssue[] => {
  const issues: ValidationIssue[] = []
  const path = `$.options.${key}`
  if (typeof value !== spec.type) return [{ path, message: `Expected ${spec.type}` }]
  if (typeof value === 'number') {
    if (spec.minimum !== undefined && value < spec.minimum) issues.push({ path, message: `Minimum is ${spec.minimum}` })
    if (spec.maximum !== undefined && value > spec.maximum) issues.push({ path, message: `Maximum is ${spec.maximum}` })
  }
  if (spec.allowedValues && !spec.allowedValues.includes(value)) issues.push({ path, message: 'Value is not allowed by this adapter' })
  if (spec.pathKind === 'job-relative' && typeof value === 'string') {
    try { assertJobRelativeFile(value, path) } catch (error) { issues.push({ path, message: error instanceof Error ? error.message : 'Invalid path' }) }
  }
  return issues
}

const validateAdapter = (job: MiningJobConfig, adapter: MinerAdapter, platform: HostPlatform) => {
  const issues: ValidationIssue[] = []
  if (job.miner.id !== adapter.id) issues.push({ path: '$.miner.id', message: `Expected adapter ${adapter.id}` })
  if (job.miner.adapterVersion !== adapter.adapterVersion) issues.push({ path: '$.miner.adapterVersion', message: `Expected adapter version ${adapter.adapterVersion}` })
  if (!adapter.supportsMinerVersion(job.miner.version)) issues.push({ path: '$.miner.version', message: 'Unsupported miner version' })
  if (!adapter.algorithms.includes(job.algorithm)) issues.push({ path: '$.algorithm', message: 'Algorithm is not supported by this adapter' })
  if (!adapter.platforms[platform]) issues.push({ path: '$.miner', message: `Miner is not available for ${platform}` })
  for (const [key, value] of Object.entries(job.options)) {
    const spec = adapter.options[key]
    if (!spec) issues.push({ path: `$.options.${key}`, message: 'Option is not allowed by this adapter' })
    else issues.push(...validateOptionValue(key, value, spec))
  }
  if (issues.length > 0) throw new MiningConfigValidationError(issues)
}

const expandUsername = (job: MiningJobConfig, template: string): string => {
  const expanded = template
    .replaceAll('{wallet}', job.payoutAddress)
    .replaceAll('{worker}', job.workerName)
  if (/[{}]/.test(expanded)) throw new Error('Username contains an unresolved placeholder')
  return expanded
}

const validateCompilation = (compiled: CompiledMiningJob) => {
  assertSafeRelativePath(compiled.process.executableRelativePath, 'executable path')
  assertSafeRelativePath(compiled.process.cwdRelativePath, 'working directory')
  if (compiled.process.outputLogRelativePath) assertJobRelativeFile(compiled.process.outputLogRelativePath, 'miner output log')
  if (compiled.process.shell !== false) throw new Error('Mining processes must run without a command shell')
  if (compiled.process.args.some((value) => value.includes('\0'))) throw new Error('Process arguments cannot contain NUL')
  const pathIndexes = new Set<number>()
  for (const binding of compiled.process.pathBindings || []) {
    if (binding.target !== 'argument') throw new Error('Unsupported process path binding target')
    if (!Number.isSafeInteger(binding.index) || binding.index < 0 || binding.index >= compiled.process.args.length) {
      throw new Error('Process path binding points outside the argument array')
    }
    if (pathIndexes.has(binding.index)) throw new Error('Process argument has more than one path binding')
    assertSafeRelativePath(binding.relativePath, 'process argument path')
    pathIndexes.add(binding.index)
  }
  for (const binding of compiled.process.secretBindings) {
    if (binding.target === 'argument' && pathIndexes.has(binding.index)) {
      throw new Error('Process argument cannot be both a path and a secret')
    }
  }
  for (const file of compiled.generatedFiles) {
    assertJobRelativeFile(file.relativePath, 'generated file')
    if (file.containsSecrets !== false) throw new Error('Generated files cannot contain secrets')
  }
}

export const compileMiningJob = (
  input: unknown,
  adapter: MinerAdapter,
  platform: HostPlatform,
): CompiledMiningJob => {
  const job = parseMiningJob(input)
  validateAdapter(job, adapter, platform)
  const compiled = adapter.compile({
    job,
    platform,
    expandUsername: (template) => expandUsername(job, template),
  })
  validateCompilation(compiled)
  return compiled
}

export const materializeProcessSpec = async (
  compiled: CompiledMiningJob,
  secretResolver: SecretResolver,
): Promise<ProcessLaunchSpec> => {
  const process: ProcessLaunchSpec = {
    ...compiled.process,
    args: [...compiled.process.args],
    env: { ...compiled.process.env },
    secretBindings: [],
    pathBindings: compiled.process.pathBindings?.map((binding) => ({ ...binding })),
  }
  for (const binding of compiled.process.secretBindings) {
    if (binding.target === 'generatedFile') continue
    const secret = await secretResolver.resolve(binding.secretRef)
    if (!secret || secret.includes('\0')) throw new Error(`Secret ${binding.secretRef} is empty or invalid`)
    if (binding.target === 'argument') process.args[binding.index] = secret
    else process.env[binding.key] = secret
  }
  return process
}

export const materializeMiningJob = async (
  compiled: CompiledMiningJob,
  secretResolver: SecretResolver,
): Promise<MaterializedMiningJob> => {
  const process = await materializeProcessSpec(compiled, secretResolver)
  const generatedFiles: MaterializedMiningJob['generatedFiles'] = compiled.generatedFiles.map((file) => ({ ...file }))
  for (const binding of compiled.process.secretBindings) {
    if (binding.target !== 'generatedFile') continue
    const secret = await secretResolver.resolve(binding.secretRef)
    if (!secret || secret.includes('\0')) throw new Error(`Secret ${binding.secretRef} is empty or invalid`)
    const file = generatedFiles[binding.fileIndex]
    if (!file) throw new Error(`Generated file binding ${binding.fileIndex} does not exist`)
    if (!file.content.includes(binding.token)) throw new Error(`Generated file secret token is missing`)
    file.content = file.content.replaceAll(binding.token, secret)
    file.containsSecrets = true
  }
  return { generatedFiles, process }
}
