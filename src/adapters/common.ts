import type {
  AdapterOptionSpec,
  MiningJobConfig,
  MiningOptionValue,
  SecretBinding,
} from '../types.js'

export const appendAdapterOptions = (
  job: MiningJobConfig,
  schema: Readonly<Record<string, AdapterOptionSpec>>,
  args: string[],
  env: Record<string, string>,
) => {
  for (const key of Object.keys(job.options).sort()) {
    const spec = schema[key]
    if (!spec) throw new Error(`Unsupported adapter option: ${key}`)
    const value: MiningOptionValue = job.options[key] as MiningOptionValue
    if (spec.environment) {
      env[spec.environment] = String(value)
      continue
    }
    if (!spec.argument) continue
    if (spec.type === 'boolean') {
      if (value === true) args.push(spec.argument)
      continue
    }
    args.push(spec.argument, String(value))
  }
}

export const redactProcessInput = (
  args: string[],
  env: Record<string, string>,
  bindings: SecretBinding[],
) => {
  const redactedArgs = [...args]
  const redactedEnv = { ...env }
  for (const binding of bindings) {
    if (binding.target === 'argument') redactedArgs[binding.index] = '<secret>'
    if (binding.target === 'environment') redactedEnv[binding.key] = '<secret>'
  }
  return { args: redactedArgs, env: redactedEnv }
}

export const minerVersionPath = (minerId: string, version: string, executable: string) => (
  `miners/${minerId}/${version}/${executable}`
)

export const jobFilePath = (jobId: string, filename: string) => `jobs/${jobId}/${filename}`

export const parseStratumPoolUrl = (urlText: string, minerName: string) => {
  const url = new URL(urlText)
  if (!['stratum+tcp:', 'stratum+ssl:'].includes(url.protocol)) {
    throw new Error(`${minerName} requires a stratum+tcp or stratum+ssl pool endpoint`)
  }
  if (!url.hostname || !url.port || (url.pathname !== '' && url.pathname !== '/')) {
    throw new Error(`${minerName} pool URL requires a host and port without a path`)
  }
  return url
}
