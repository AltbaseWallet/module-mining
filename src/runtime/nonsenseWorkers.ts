import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import type { MiningProcessChild, RunningMiningProcess } from './launcher.js'
import { nonsenseOutput } from './nonsenseOutput.js'

// One upstream process hashes on one CPU. Group the requested processes under
// the existing host's single-job lifecycle without modifying that host.
export const launchNonsenseWorkers = async (
  count: number,
  createWorker: (index: number) => Promise<RunningMiningProcess>,
): Promise<RunningMiningProcess> => {
  if (!Number.isSafeInteger(count) || count < 1 || count > 1024) throw new Error('Invalid Nonsense worker count')
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const child: MiningProcessChild = Object.assign(new EventEmitter(), {
    stdout, stderr,
    stdin: new Writable({ write(_chunk, _encoding, callback) { callback() } }),
    pid: undefined as number | undefined,
    exitCode: null as number | null,
    signalCode: null as NodeJS.Signals | null,
  })
  child.on('error', () => {}) // Hosts attach their observer after launch returns.
  const workers: RunningMiningProcess[] = []
  const closed = new Set<number>()
  const rates = new Map<number, { value: number; at: number }>()
  let starting = true
  let stopping = false
  let finished = false
  let ready = false
  let failure: Error | null = null
  let timer: NodeJS.Timeout | undefined
  let stoppingPromise: Promise<void> | undefined

  const publishHashrate = () => {
    if (stopping || rates.size === 0) return
    const now = Date.now()
    const sum = [...rates.values()].reduce((total, rate) => total + (now - rate.at <= 30_000 ? rate.value : 0), 0)
    stdout.write(`Hashrate: ${Number(sum.toFixed(6))} H/s\n`)
    if (sum > 0 && !ready) {
      ready = true
      stdout.write('Mining started: Nonsense CPU worker group is hashing\n')
    }
  }
  const finishIfClosed = () => {
    if (finished || starting || closed.size !== workers.length) return
    finished = true
    if (timer) clearInterval(timer)
    child.exitCode = failure ? 1 : 0
    stdout.end()
    stderr.end()
    child.emit('exit', child.exitCode, null)
    child.emit('close', child.exitCode, null)
  }
  const stop = (gracePeriodMs?: number) => {
    stopping = true
    if (timer) clearInterval(timer)
    if (!stoppingPromise) {
      stoppingPromise = Promise.allSettled(workers.map(worker => worker.stop(gracePeriodMs))).then(results => {
        const errors = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
        if (errors.length) throw new AggregateError(errors.map(result => result.reason), 'Some Nonsense workers could not be stopped')
      })
    }
    return stoppingPromise
  }
  const fail = (error: Error) => {
    if (failure || stopping) return
    failure = error
    child.emit('error', error)
    void stop().catch(stopError => child.emit('error', stopError))
  }

  try {
    for (let index = 0; index < count; index++) {
      if (failure) throw failure
      const worker = await createWorker(index)
      workers.push(worker)
      child.pid ??= worker.child.pid
      const prefix = `[NNN worker ${index + 1}/${count}] `
      worker.child.stdout.pipe(nonsenseOutput({ prefix, normalizeHashrate: false, announceReady: false,
        onHashrate: rate => { rates.set(index, { value: rate, at: Date.now() }); publishHashrate() },
      })).pipe(stdout, { end: false })
      worker.child.stderr.pipe(nonsenseOutput({ prefix, normalizeHashrate: false, announceReady: false }))
        .pipe(stderr, { end: false })
      worker.child.once('error', error => fail(new Error(`Nonsense worker ${index + 1} failed: ${error.message}`)))
      worker.child.once('close', (code, signal) => {
        closed.add(index)
        rates.delete(index)
        if (!stopping) fail(new Error(`Nonsense worker ${index + 1} exited unexpectedly (code ${code ?? 'none'}, signal ${signal ?? 'none'})`))
        finishIfClosed()
      })
      if (stopping) {
        // Another worker may fail while the next executable is being opened.
        // Include this late process in cleanup even if Stop already began.
        await worker.stop()
        throw failure || new Error('Nonsense worker launch was stopped')
      }
    }
    starting = false
    if (failure) throw failure
    stdout.write(`Started ${workers.length} Nonsense CPU workers\n`)
    timer = setInterval(publishHashrate, 5_000)
    timer.unref()
    return { child, executable: workers[0]!.executable, stop }
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error))
    starting = false
    // A launch error can occur after an earlier Stop snapshot was created.
    // Stop the complete list, including workers added during that operation.
    stopping = true
    if (timer) clearInterval(timer)
    const results = await Promise.allSettled(workers.map(worker => worker.stop()))
    finishIfClosed()
    const cleanupErrors = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    // AggregateError already retains the caught launch failure as its first error.
    // eslint-disable-next-line preserve-caught-error
    if (cleanupErrors.length) throw new AggregateError([failure, ...cleanupErrors.map(result => result.reason)], 'Nonsense launch and cleanup failed')
    throw failure
  }
}
