import { nonsenseOutput } from './nonsenseOutput.js'
import { launchNonsenseWorkers } from './nonsenseWorkers.js'
import { spawn } from 'node:child_process'
import type { EventEmitter } from 'node:events'
import type { Readable, Writable } from 'node:stream'
import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { MaterializedMiningJob, ProcessLaunchSpec } from '../types.js'
import { resolveInside } from '../security/pathPolicy.js'

export type MiningProcessChild = EventEmitter & {
  stdout: Readable
  stderr: Readable
  stdin: Writable
  pid?: number
  exitCode: number | null
  signalCode: NodeJS.Signals | null
}

export type RunningMiningProcess = {
  child: MiningProcessChild
  executable: string
  stop(gracePeriodMs?: number): Promise<void>
}

const assertRealFileInside = async (root: string, relativePath: string, label: string) => {
  const resolved = resolveInside(root, relativePath, label)
  const metadata = await lstat(resolved)
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new Error(`${label} must be a regular file, not a symlink`)
  const actual = await realpath(resolved)
  const actualRoot = await realpath(root)
  if (actual !== actualRoot && !actual.startsWith(`${actualRoot}${path.sep}`)) throw new Error(`${label} leaves the module storage root`)
  return actual
}

export const writeRuntimeFiles = async (storageRoot: string, materialized: MaterializedMiningJob) => {
  for (const file of materialized.generatedFiles) {
    const destination = resolveInside(storageRoot, file.relativePath, 'generated file')
    await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
    await writeFile(destination, file.content, { encoding: 'utf8', mode: 0o600 })
  }
}

export const launchMiningProcess = async (
  storageRoot: string,
  processSpec: ProcessLaunchSpec,
): Promise<RunningMiningProcess> => {
  if (processSpec.shell !== false) throw new Error('Mining process shell mode is forbidden')
  if (processSpec.secretBindings.length > 0) throw new Error('Process secrets must be materialized before launch')
  if (processSpec.nonsenseWorkers !== undefined) {
    if (processSpec.stdoutFormat !== 'nonsense' || !Number.isSafeInteger(processSpec.nonsenseWorkers)
      || processSpec.nonsenseWorkers < 1 || processSpec.nonsenseWorkers > 1024) {
      throw new Error('Invalid Nonsense worker count')
    }
    if (processSpec.nonsenseWorkers > 1) {
      return launchNonsenseWorkers(processSpec.nonsenseWorkers, async () => {
        const worker = await launchMiningProcess(storageRoot, { ...processSpec, nonsenseWorkers: undefined, stdoutFormat: undefined })
        // The official miner does not read console commands. A pipe closing
        // during Stop must not turn into an unhandled Electron error.
        worker.child.stdin.on('error', () => {})
        return worker
      })
    }
  }
  const executable = await assertRealFileInside(storageRoot, processSpec.executableRelativePath, 'miner executable')
  const cwd = resolveInside(storageRoot, processSpec.cwdRelativePath, 'miner working directory')
  const args = [...processSpec.args]
  for (const binding of processSpec.pathBindings || []) {
    if (binding.target !== 'argument' || !Number.isSafeInteger(binding.index) || binding.index < 0 || binding.index >= args.length) {
      throw new Error('Invalid process path binding')
    }
    args[binding.index] = resolveInside(storageRoot, binding.relativePath, 'process argument path')
  }
  const child = spawn(executable, args, {
    cwd,
    env: { ...process.env, ...processSpec.env },
    shell: false,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  if (processSpec.stdoutFormat === 'nonsense') {
    child.stdin.on('error', () => {})
    const normalized = child.stdout.pipe(nonsenseOutput())
    Object.defineProperty(child, 'stdout', { value: normalized })
  }

  const waitForExit = () => new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve()
    child.once('exit', () => resolve())
  })

  const signalProcessTree = (signal: NodeJS.Signals) => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return
    if (process.platform === 'win32') {
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
      })
      killer.once('error', () => {
        if (child.exitCode === null) child.kill(signal)
      })
      return
    }
    try {
      process.kill(-child.pid, signal)
    } catch {
      if (child.exitCode === null) child.kill(signal)
    }
  }

  return {
    child,
    executable,
    stop: async (gracePeriodMs = 8_000) => {
      if (child.exitCode !== null || child.signalCode !== null) return
      if (child.stdin.writable) {
        try { child.stdin.write('q\n') } catch {
          // Some miners do not expose a console command channel.
        }
      }
      await Promise.race([
        waitForExit(),
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, Math.min(1_500, gracePeriodMs))
          timer.unref()
        }),
      ])
      if (child.exitCode !== null || child.signalCode !== null) return
      signalProcessTree('SIGTERM')
      const exited = waitForExit()
      await Promise.race([
        exited,
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, gracePeriodMs)
          timer.unref()
        }),
      ])
      if (child.exitCode === null && child.signalCode === null) {
        signalProcessTree('SIGKILL')
        await Promise.race([
          waitForExit(),
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 2_000)
            timer.unref()
          }),
        ])
      }
      if (child.exitCode === null && child.signalCode === null) {
        throw new Error(`Miner process ${child.pid ?? 'unknown'} did not stop`)
      }
    },
  }
}
