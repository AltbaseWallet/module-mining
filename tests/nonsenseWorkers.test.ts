import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import type { MiningProcessChild, RunningMiningProcess } from '../src/runtime/launcher.js'
import { launchNonsenseWorkers } from '../src/runtime/nonsenseWorkers.js'

const fakeWorker = (pid: number) => {
  const stdout = new PassThrough(), stderr = new PassThrough()
  const child: MiningProcessChild = Object.assign(new EventEmitter(), {
    stdout, stderr, stdin: new PassThrough(), pid,
    exitCode: null as number | null, signalCode: null as NodeJS.Signals | null,
  })
  let stops = 0
  const close = (code = 0) => {
    if (child.exitCode !== null) return
    child.exitCode = code
    stdout.end(); stderr.end()
    child.emit('exit', code, null)
    child.emit('close', code, null)
  }
  const worker: RunningMiningProcess = { child, executable: 'fixture-nonsenseminer', stop: async () => { stops++; close() } }
  return { worker, close, stdout, stderr, stops: () => stops }
}

test('selected NNN workers report aggregate speed and stop as one managed job', async () => {
  const workers = [fakeWorker(11), fakeWorker(12)]
  const group = await launchNonsenseWorkers(2, async index => workers[index]!.worker)
  let output = '', errors = ''
  group.child.stdout.on('data', chunk => { output += chunk })
  group.child.stderr.on('data', chunk => { errors += chunk })
  workers[0]!.stdout.write('Current hash rate is 0.10 Khash/s\n')
  workers[1]!.stdout.write('Current hash ra')
  workers[1]!.stdout.write('te is 0.20 Khash/s\nSubmitting block ' + 'a'.repeat(64) + '\n')
  workers[1]!.stderr.write('fixture diagnostic\n')
  await new Promise(resolve => setImmediate(resolve))
  assert.match(output, /Started 2 Nonsense CPU workers/)
  assert.match(output, /Hashrate: 300 H\/s/)
  assert.doesNotMatch(output, /Hashrate: 200 H\/s/)
  assert.match(output, /\[NNN worker 2\/2\] Submitting block/)
  assert.doesNotMatch(output, /accepted/i)
  assert.match(errors, /\[NNN worker 2\/2\] fixture diagnostic/)
  const closed = once(group.child, 'close')
  await group.stop()
  assert.deepEqual(await closed, [0, null])
  assert(workers.every(worker => worker.stops() === 1))
})

test('stale worker speeds are excluded from the aggregate', async context => {
  let now = 0
  context.mock.method(Date, 'now', () => now)
  const workers = [fakeWorker(21), fakeWorker(22)]
  const group = await launchNonsenseWorkers(2, async index => workers[index]!.worker)
  let output = ''
  group.child.stdout.on('data', chunk => { output += chunk })
  group.child.stderr.resume()
  workers[0]!.stdout.write('Current hash rate is 0.10 Khash/s\n')
  workers[1]!.stdout.write('Current hash rate is 0.20 Khash/s\n')
  now = 31_000
  workers[0]!.stdout.write('Current hash rate is 0.15 Khash/s\n')
  await new Promise(resolve => setImmediate(resolve))
  const rates = [...output.matchAll(/Hashrate: ([\d.]+) H\/s/g)].map(match => Number(match[1]))
  assert.equal(rates.at(-1), 150)
  await group.stop()
})

test('a worker crash stops the remaining workers and reports one failed job', async () => {
  const workers = [fakeWorker(31), fakeWorker(32), fakeWorker(33)]
  const group = await launchNonsenseWorkers(3, async index => workers[index]!.worker)
  group.child.stdout.resume(); group.child.stderr.resume()
  const failures: Error[] = []
  group.child.on('error', error => failures.push(error))
  const closed = new Promise<unknown[]>(resolve => group.child.once('close', (...args) => resolve(args)))
  workers[1]!.close(7)
  assert.deepEqual(await closed, [1, null])
  assert.equal(failures.length, 1)
  assert.match(failures[0]!.message, /worker 2 exited unexpectedly/)
  assert(workers.every(worker => worker.worker.child.exitCode !== null))
  await group.stop()
})

test('partial NNN startup failure cleans up previously launched processes', async () => {
  const first = fakeWorker(41)
  await assert.rejects(launchNonsenseWorkers(3, async index => {
    if (index === 1) throw new Error('fixture executable unavailable')
    return first.worker
  }), /fixture executable unavailable/)
  assert.equal(first.worker.child.exitCode, 0)
})

test('a process finishing launch during another worker failure is also stopped', async () => {
  const first = fakeWorker(51), second = fakeWorker(52)
  await assert.rejects(launchNonsenseWorkers(2, async index => {
    if (index === 0) return first.worker
    first.close(9)
    await new Promise(resolve => setImmediate(resolve))
    return second.worker
  }), /worker 1 exited unexpectedly/)
  assert.equal(first.worker.child.exitCode, 9)
  assert.equal(second.worker.child.exitCode, 0)
})

test('invalid NNN group sizes never spawn a process', async () => {
  for (const count of [0, -1, 1.5, 1025, Number.NaN]) {
    await assert.rejects(launchNonsenseWorkers(count, async () => { throw new Error('must not spawn') }), /Invalid Nonsense worker count/)
  }
})
