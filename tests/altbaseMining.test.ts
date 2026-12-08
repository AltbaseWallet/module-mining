import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import test from 'node:test'
import type { Worker } from 'node:worker_threads'
import { createAltbaseCpuMiner, stratumEndpoint } from '../src/runtime/altbaseCpuMiner.js'

const address = '0x001' + '1'.repeat(37)
const genesisHash = '0xacd80518e16fcc3fc155540b840f07aea20291cdd8d4619b9eba186560dd48f3'
const gateway = {
  coin: 'altbase', status: 'active', chainId: 746202601, genesisHash,
  stratum: ['stratum+tcp://altbase01-srv-dev.altbase.io:3335'],
}
const directory = {
  status: 'active',
  algorithms: {
    sha256: { stratum: [{ url: 'stratum+tcp://altbase01-srv-dev.altbase.io:3335' }] },
    scrypt: { stratum: [{ url: 'stratum+tcp://altbase01-srv-dev.altbase.io:3334' }] },
    kawpow: { stratum: [{ url: 'stratum+tcp://altbase01-srv-dev.altbase.io:3333' }] },
  },
}

const fakeWorker = () => Object.assign(new EventEmitter(), { terminate: async () => 0 }) as unknown as Worker

test('resolves official Stratum ports, retains the legacy SHA-256d action, and selects Scrypt', async () => {
  const starts: Array<Record<string, unknown>> = []
  const miner = createAltbaseCpuMiner({
    fetchPool: async url => new Response(JSON.stringify(String(url).includes('api.altbase.io') ? gateway : directory)),
    availableThreads: () => 4,
    spawn: options => { starts.push(options); return fakeWorker() },
  })
  const status = await miner.status()
  assert.match(status.officialPools.kawpow || '', /:3333$/)
  assert.match(status.officialPools.scrypt || '', /:3334$/)
  assert.match(status.officialPools.sha256d || '', /:3335$/)
  await miner.start(address)
  assert.equal(starts[0]?.algorithm, 'sha256d')
  assert.equal(starts[0]?.port, 3335)
  await miner.stop()
  await miner.start({ address, cpuThreads: 2, algorithm: 'scrypt' })
  assert.equal(starts[1]?.port, 3334)
  assert.equal(starts[1]?.cpuThreads, 2)
  await miner.stop()
})

test('custom TLS and solo node settings never request or fall back to the official pool', async () => {
  const starts: Array<Record<string, unknown>> = []
  const miner = createAltbaseCpuMiner({
    fetchPool: async () => { throw new Error('network is intentionally disabled') },
    spawn: options => { starts.push(options); return fakeWorker() },
  })
  await miner.start({ address, connection: 'custom', endpoint: 'stratum+ssl://scrypt.example:443', algorithm: 'scrypt', worker: 'rig-1', password: 'd=1000' })
  assert.equal(starts[0]?.tls, true)
  assert.equal(starts[0]?.worker, address + '.rig-1')
  assert.equal(starts[0]?.password, 'd=1000')
  await miner.stop()
  await miner.start({ address, connection: 'solo', endpoint: 'stratum+tcp://127.0.0.1:3335' })
  assert.equal(starts[1]?.host, '127.0.0.1')
  assert.equal(starts[1]?.port, 3335)
  await miner.stop()
  await assert.rejects(miner.start({ address, connection: 'solo' }), /valid Stratum URL/)
  await assert.rejects(miner.start({ address, algorithm: 'ethash' }), /CPU mining/)
  assert.equal(stratumEndpoint('stratum+tcp://user:pass@pool.example:3333', false), null)
  assert.equal(stratumEndpoint('stratum+tcp://other.example:3333'), null)
  assert.deepEqual(stratumEndpoint('stratum+tcp://[::1]:3333', false), { host: '::1', port: 3333 })
})

const { scryptHash, shareTarget, createWork, loadKawpow } = createRequire(import.meta.url)('../src/altbase-cpu-worker.cjs')

test('Scrypt follows the network proof-of-work parameters and share target', () => {
  assert.equal(scryptHash(Buffer.alloc(80)).toString('hex'), '161d0876f3b93b1048cda1bdeaa7332ee210f7131b42013cb43913a6553a4b69')
  assert.equal(shareTarget(1, 'scrypt'), 1n << 240n)
  assert.equal(shareTarget(1, 'sha256d'), 1n << 224n)
})

test('KawPoW WebAssembly matches the Altbase Core Ravencoin block vector', { timeout: 55_000 }, async () => {
  const wasm = await loadKawpow()
  const seed = '6b7fe9651d4c13b078206f499a8bf24cfe4fb734f8627aa5eadf268f6b2c57ed'
  assert.match(wasm.prepare(2976194, '00'.repeat(32)), /seed/)
  assert.equal(wasm.prepare(2976194, seed), null)
  const [mix] = wasm.hash('de5c89c8f378529b5afb71baca3807ce6128c6dc55a9a50245083f917a4dc0d5', '863f502af7e5e397')
  assert.equal(mix, '8b8f4943ded1d7c80a8a51f81c9b17f70bd011b977d8e4cafa464bde49673703')
})

for (const algorithm of ['scrypt', 'kawpow'] as const) test('packaged ' + algorithm + ' CPU worker submits shares to a local Stratum fixture', { timeout: 45_000 }, async () => {
  const isKawpow = algorithm === 'kawpow'
  const header = 'ab'.repeat(32)
  const target = 'ff'.repeat(32)
  const work = isKawpow
    ? ['fixture', header, '00'.repeat(32), target, true, 1, '1d00ffff']
    : ['fixture', '00'.repeat(32), '00', '00', [], '00000001', '1d00ffff', 'abcdef00', true]
  const difficulty = 1 / 65536
  const entry = new URL('../src/runtime-bundle.js', import.meta.url)
  const installed: typeof import('../src/runtime/altbaseCpuMiner.js') = await import(entry.href)
  const miner = installed.createAltbaseCpuMiner({
    availableThreads: () => 1,
    fetchPool: async () => { throw new Error('network is intentionally disabled') },
  })
  let resolveShare!: () => void
  let rejectShare!: (error: unknown) => void
  const submitted = new Promise<void>((resolve, reject) => { resolveShare = resolve; rejectShare = reject })
  const server = createServer(socket => {
    let buffer = ''
    let shared = false
    socket.setEncoding('utf8')
    socket.on('error', error => {
      if (!shared || (error as NodeJS.ErrnoException).code !== 'ECONNRESET') rejectShare(error)
    })
    socket.on('data', chunk => {
      buffer += chunk
      let pos = buffer.indexOf('\n')
      while (pos !== -1) {
        const input = JSON.parse(buffer.slice(0, pos))
        buffer = buffer.slice(pos + 1)
        const send = (response: Record<string, unknown>) => socket.write(JSON.stringify(response) + '\n')
        const reply = (result: unknown) => send({ id: input.id, result, error: null })
        try {
          if (input.method === 'mining.subscribe') reply(isKawpow ? [null, '7f'] : [[], '0102', 4])
          if (input.method === 'mining.authorize') {
            assert.deepEqual(input.params, [address + '.fixture', 'x'])
            reply(true)
            send({ method: isKawpow ? 'mining.set_target' : 'mining.set_difficulty', params: [isKawpow ? target : difficulty] })
            send({ method: 'mining.notify', params: work })
          }
          if (input.method === 'mining.submit') {
            const [user, job] = input.params
            assert.equal(user, address + '.fixture')
            assert.equal(job, 'fixture')
            if (isKawpow) {
              const [, , nonce, workHeader, mix] = input.params
              assert.match(nonce, /^7f[a-f0-9]{14}$/)
              assert.equal(workHeader, header)
              assert.match(mix, /^[a-f0-9]{64}$/)
            } else {
              const [, , extraNonce, time, nonce] = input.params
              assert.equal(time, 'abcdef00')
              const { header: workHeader } = createWork(work, '0102', extraNonce)
              workHeader.writeUInt32LE(parseInt(nonce, 16), 76)
              const hash = BigInt('0x' + scryptHash(workHeader).reverse().toString('hex'))
              assert.ok(hash <= shareTarget(difficulty, 'scrypt'))
            }
            shared = true
            reply(true)
            resolveShare()
          }
        } catch (error) { rejectShare(error) }
        pos = buffer.indexOf('\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const listener = server.address()
    assert.ok(listener && typeof listener === 'object')
    await miner.start({ address, worker: 'fixture', algorithm, connection: 'solo', endpoint: 'stratum+tcp://127.0.0.1:' + listener.port })
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([submitted, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Fixture received no share')), 35_000) })])
    } finally { clearTimeout(timer) }
    const deadline = Date.now() + 1000
    while ((await miner.status()).accepted === 0 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.ok((await miner.status()).accepted > 0)
  } finally {
    await miner.stop()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
