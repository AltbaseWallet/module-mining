'use strict'

const { createHash, randomBytes, scryptSync } = require('node:crypto')
const { readFile } = require('node:fs/promises')
const { createConnection, isIP } = require('node:net')
const path = require('node:path')
const { connect: connectTls } = require('node:tls')
const { parentPort, workerData, Worker } = require('node:worker_threads')

const lastNonce = 0xffffffff
const maxPendingShares = 8
const maxKawpowHeight = 14_000_000

const doubleSha = bytes => createHash('sha256').update(createHash('sha256').update(bytes).digest()).digest()
const scryptHash = bytes => scryptSync(bytes, bytes, 32, { N: 1024, r: 1, p: 1 })
const hex = (value, bytes) =>
  typeof value === 'string' && (bytes === undefined || value.length === bytes * 2)
  && value.length % 2 === 0 && /^[\da-f]*$/i.test(value)

function shareTarget(difficulty, algorithm = 'sha256d') {
  if (typeof difficulty !== 'number' || !Number.isFinite(difficulty) || difficulty <= 0) throw Error('Invalid pool difficulty')
  const [mantissa, power] = difficulty.toExponential().split('e')
  const fraction = mantissa.split('.')[1]?.length ?? 0
  const digits = BigInt(mantissa.replace('.', ''))
  const exponent = Number(power) - fraction
  const target = algorithm === 'kawpow' ? 255n << 216n : 1n << (algorithm === 'scrypt' ? 240n : 224n)
  return exponent >= 0 ? target / (digits * 10n ** BigInt(exponent))
    : target * 10n ** BigInt(-exponent) / digits
}

function createWork(params, extraNonce1, extraNonce2) {
  const [id, previous, first, last, branch, version, bits, time] = params
  if (typeof id !== 'string' || id.length > 128 || !hex(previous, 32)
    || !hex(first) || !hex(last) || first.length + last.length > 16_384
    || !Array.isArray(branch) || branch.length > 32 || !branch.every(part => hex(part, 32))
    || ![version, bits, time].every(part => hex(part, 4))) throw Error('Invalid Altbase Stratum job')
  let merkle = doubleSha(Buffer.from(first + extraNonce1 + extraNonce2 + last, 'hex'))
  for (const part of branch) merkle = doubleSha(Buffer.concat([merkle, Buffer.from(part, 'hex')]))
  const header = Buffer.alloc(80)
  header.writeUInt32LE(parseInt(version, 16))
  Buffer.from(previous, 'hex').swap32().copy(header, 4)
  merkle.copy(header, 36)
  header.writeUInt32LE(parseInt(time, 16), 68)
  header.writeUInt32LE(parseInt(bits, 16), 72)
  return { header, id, time }
}

function kawpowHex(string) {
  return typeof string === 'string' ? string.replace(/^0x/i, '').toLowerCase() : ''
}

function kawpowTarget(string) {
  const raw = kawpowHex(string)
  if (!hex(raw, 32) || !/[1-9a-f]/.test(raw)) throw Error('Invalid KawPoW target')
  return BigInt('0x' + raw)
}

function createKawpowWork(params) {
  const [id, header, seed, rawTarget, , height] = params
  const headerHash = kawpowHex(header)
  const seedHash = kawpowHex(seed)
  if (typeof id !== 'string' || id.length > 128 || !hex(headerHash, 32) || !hex(seedHash, 32)
    || !Number.isSafeInteger(height) || height < 0 || height > maxKawpowHeight) throw Error('Invalid KawPoW Stratum job')
  return { id, headerHash, seedHash, height, target: kawpowTarget(rawTarget) }
}

async function loadKawpow() {
  require('./kawpow/wasm-exec.cjs')
  const go = new globalThis.Go()
  const bytes = await readFile(path.join(__dirname, 'kawpow', 'kawpow.wasm'))
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
  // The Go runtime stays active to serve hashing calls inside this worker.
  void go.run(instance).catch(error => parentPort?.postMessage({ type: 'error', error: error.message }))
  const engine = globalThis.altbaseKawpow
  if (!engine) throw Error('Could not initialize KawPoW')
  return engine
}

function hashKawpowWork({ index, cpuThreads }) {
  const engine = loadKawpow()
  let work
  let scanning = false
  let sharesInFlight = false
  let hashes = 0
  let hashesAt = Date.now()
  const step = BigInt(cpuThreads)
  const fail = () => {
    work = null
    parentPort.postMessage({ type: 'error', error: 'Could not hash the KawPoW job or prepare its verification cache' })
    parentPort.close()
  }
  const scan = () => {
    if (!work) { scanning = false; return }
    if (work.nonce > work.lastNonce) {
      parentPort.postMessage({ type: 'exhausted', generation: work.generation })
      scanning = false
      return
    }
    const nonce = work.nonce.toString(16).padStart(16, '0')
    try {
      const digest = work.engine.hash(work.headerHash, nonce)
      if (!digest || !hex(digest[0], 32) || !hex(digest[1], 32)) throw Error('Invalid KawPoW hash result')
      hashes++
      const value = BigInt('0x' + digest[1])
      if (!sharesInFlight && value <= work.target) {
        sharesInFlight = true
        parentPort.postMessage({ type: 'shares', generation: work.generation, shares: [{ nonce, mixHash: digest[0], value }] })
      }
      const now = Date.now()
      if (now - hashesAt >= 1000) {
        parentPort.postMessage({ type: 'rate', generation: work.generation, rate: Math.round(hashes * 1000 / (now - hashesAt)) })
        hashes = 0
        hashesAt = now
      }
      work.nonce += step
      setImmediate(scan)
    } catch { fail() }
  }
  parentPort.on('message', async message => {
    if (message.type === 'shares-handled') sharesInFlight = false
    if (message.type === 'target' && message.generation === work?.generation) work.target = message.target
    if (message.type !== 'work') return
    try {
      const ready = await engine
      const error = ready.prepare(message.height, message.seedHash)
      if (error) throw Error(error)
      work = { ...message, engine: ready, nonce: message.firstNonce + BigInt(index) }
      if (!scanning) {
        scanning = true
        setImmediate(scan)
      }
    } catch { fail() }
  })
}

function hashWork({ index, cpuThreads, algorithm }) {
  let work
  let scanning = false
  let sharesInFlight = false
  let hashes = 0
  let hashesAt = Date.now()
  const hash = algorithm === 'scrypt' ? scryptHash : doubleSha
  const batchSize = algorithm === 'scrypt' ? 64 : 2048

  function scan() {
    const shares = []
    for (let count = 0; count < batchSize && work.nonce <= lastNonce; count++) {
      work.header.writeUInt32LE(work.nonce, 76)
      const digest = hash(work.header)
      hashes++
      if (!sharesInFlight && shares.length < maxPendingShares) {
        const value = BigInt('0x' + digest.reverse().toString('hex'))
        if (value <= work.target) shares.push({ nonce: work.nonce, value })
      }
      work.nonce += cpuThreads
    }
    if (shares.length) {
      sharesInFlight = true
      parentPort.postMessage({ type: 'shares', generation: work.generation, shares })
    }
    const now = Date.now()
    if (now - hashesAt >= 1000) {
      parentPort.postMessage({ type: 'rate', generation: work.generation, rate: Math.round(hashes * 1000 / (now - hashesAt)) })
      hashes = 0
      hashesAt = now
    }
    if (work.nonce > lastNonce) {
      parentPort.postMessage({ type: 'exhausted', generation: work.generation })
      scanning = false
      return
    }
    setImmediate(scan)
  }

  parentPort.on('message', message => {
    if (message.type === 'shares-handled') sharesInFlight = false
    if (message.type === 'target' && message.generation === work?.generation) work.target = message.target
    if (message.type !== 'work') return
    work = { ...message, header: Buffer.from(message.header), nonce: index }
    if (!scanning) {
      scanning = true
      setImmediate(scan)
    }
  })
}

function mine({ host, port, address, worker = address, password = 'x', cpuThreads = 1, algorithm = 'sha256d', tls = false }) {
  const socket = tls
    ? connectTls({ host, port, ...(isIP(host) ? {} : { servername: host }) })
    : createConnection({ host, port })
  const requests = new Map()
  const hashers = []
  const rates = new Array(cpuThreads).fill(0)
  const exhausted = new Set()
  let buffer = ''
  let sequence = 0
  let phase = 'connecting'
  let extraNonce1
  let extraNonce2Bytes
  let extraNonce2Counter
  let kawpowPrefix = ''
  let target
  let current
  let work
  let generation = 0
  let accepted = 0
  let rejected = 0
  let hashrate = 0
  let authorized = false
  let submitting = 0
  let timeout

  const update = (error) => parentPort.postMessage({ phase, hashrate, accepted, rejected, error })
  const fail = (error) => {
    if (phase === 'failed') return
    phase = 'failed'
    hashrate = 0
    clearTimeout(timeout)
    socket.destroy()
    for (const hasher of hashers) void hasher.terminate()
    update(error)
    parentPort.close()
  }
  const arm = (message) => {
    clearTimeout(timeout)
    timeout = setTimeout(() => fail(message), 30_000)
  }
  const send = (method, params, receive) => {
    const id = ++sequence
    requests.set(id, receive)
    socket.write(JSON.stringify({ id, method, params }) + '\n')
  }

  function installWork() {
    if (!current || (algorithm !== 'kawpow' && target === undefined) || !authorized || phase === 'failed') return
    clearTimeout(timeout)
    if (algorithm === 'kawpow') {
      work = { ...createKawpowWork(current), generation: ++generation }
      target = work.target
    } else {
      const extraNonce2 = extraNonce2Counter.toString(16).padStart(extraNonce2Bytes * 2, '0')
      extraNonce2Counter = BigInt.asUintN(extraNonce2Bytes * 8, extraNonce2Counter + 1n)
      work = { ...createWork(current, extraNonce1, extraNonce2), extraNonce2, generation: ++generation }
    }
    exhausted.clear()
    if (!hashers.length) {
      try {
        for (let index = 0; index < cpuThreads; index++) {
          const hasher = new Worker(__filename, { workerData: { role: 'hash', index, cpuThreads, algorithm } })
          hasher.on('message', message => handleHashResult(index, message))
          hasher.on('error', () => fail('Altbase CPU hashing worker failed'))
          hasher.on('exit', () => fail('Altbase CPU hashing worker stopped'))
          hashers.push(hasher)
        }
      } catch {
        return fail('Could not start all Altbase CPU hashing workers')
      }
    }
    phase = 'mining'
    const nonceBytes = 8 - kawpowPrefix.length / 2
    const payload = algorithm === 'kawpow'
      ? { ...work, firstNonce: BigInt('0x' + kawpowPrefix + randomBytes(nonceBytes).toString('hex')),
        lastNonce: BigInt('0x' + kawpowPrefix + 'ff'.repeat(nonceBytes)) }
      : { header: work.header }
    for (const hasher of hashers) hasher.postMessage({ type: 'work', generation, target, ...payload })
    update()
  }

  function handleHashResult(index, message) {
    if (phase !== 'mining') return
    if (message.type === 'error') return fail(message.error)
    if (message.type === 'shares') hashers[index].postMessage({ type: 'shares-handled' })
    if (message.generation !== generation) return
    if (message.type === 'shares') {
      for (const { nonce, mixHash, value } of message.shares) {
        if (submitting >= maxPendingShares) break
        if (value > target) continue
        submitting++
        const submission = algorithm === 'kawpow'
          ? [worker, work.id, nonce, work.headerHash, mixHash]
          : [worker, work.id, work.extraNonce2, work.time, nonce.toString(16).padStart(8, '0')]
        send('mining.submit', submission, reply => {
          submitting--
          if (reply.result === true) accepted++
          else rejected++
          update()
        })
      }
    } else if (message.type === 'rate') {
      rates[index] = message.rate
      hashrate = rates.reduce((sum, rate) => sum + rate, 0)
      update()
    } else if (message.type === 'exhausted') {
      exhausted.add(index)
      if (exhausted.size === cpuThreads) installWork()
    }
  }

  function incoming(message) {
    if (typeof message?.id === 'number' && requests.has(message.id)) {
      const callback = requests.get(message.id)
      requests.delete(message.id)
      callback(message)
    } else if (message?.method === 'mining.set_difficulty') {
      target = shareTarget(message.params?.[0], algorithm)
      if (!work) installWork()
      else for (const hasher of hashers) hasher.postMessage({ type: 'target', generation, target })
    } else if (message?.method === 'mining.set_target' && algorithm === 'kawpow') {
      target = kawpowTarget(message.params?.[0])
      if (work) for (const hasher of hashers) hasher.postMessage({ type: 'target', generation, target })
    } else if (message?.method === 'mining.notify') {
      current = message.params
      installWork()
    }
  }

  socket.setEncoding('utf8')
  socket.on('error', () => fail('Could not connect to Altbase Stratum'))
  socket.on('close', () => fail('Altbase Stratum disconnected'))
  socket.on('data', chunk => {
    buffer += chunk
    if (buffer.length > 256_000) return fail('Oversized Altbase Stratum response')
    try {
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end).trim()
        buffer = buffer.slice(end + 1)
        if (line) incoming(JSON.parse(line))
      }
    } catch { fail('Altbase Stratum returned malformed work') }
  })
  socket.once(tls ? 'secureConnect' : 'connect', () => {
    arm('Altbase Stratum did not send a mining job')
    send('mining.subscribe', ['AltbaseWallet/CPU'], reply => {
      const [, first, size] = Array.isArray(reply.result) ? reply.result : []
      if (algorithm === 'kawpow') {
        if (!Array.isArray(reply.result)) return fail('KawPoW Stratum subscription failed')
        const prefix = kawpowHex(first)
        if (!hex(prefix) || prefix.length > 14) return fail('Invalid KawPoW nonce prefix')
        kawpowPrefix = prefix
      } else if (!hex(first) || first.length === 0 || first.length > 32 || !Number.isInteger(size) || size < 1 || size > 16) {
        return fail('Altbase Stratum subscription failed')
      } else {
        extraNonce1 = first
        extraNonce2Bytes = size
        extraNonce2Counter = BigInt('0x' + randomBytes(size).toString('hex'))
      }
      send('mining.authorize', [worker, password], authorization => {
        if (authorization.result !== true) return fail('Altbase Stratum did not accept the payout address')
        authorized = true
        phase = 'waiting'
        update()
        installWork()
      })
    })
  })
  arm('Altbase Stratum connection timed out')
}

if (parentPort) {
  if (workerData.role === 'hash') {
    if (workerData.algorithm === 'kawpow') hashKawpowWork(workerData)
    else hashWork(workerData)
  }
  else mine(workerData)
}
module.exports = { createWork, createKawpowWork, doubleSha, loadKawpow, scryptHash, shareTarget }
