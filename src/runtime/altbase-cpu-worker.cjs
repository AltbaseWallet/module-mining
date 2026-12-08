'use strict'

const { createHash, randomBytes } = require('node:crypto')
const { createConnection } = require('node:net')
const { parentPort, workerData, Worker } = require('node:worker_threads')

const lastNonce = 0xffffffff
const maxPendingShares = 8

const doubleSha = bytes => createHash('sha256').update(createHash('sha256').update(bytes).digest()).digest()
const hex = (value, bytes) =>
  typeof value === 'string' && (bytes === undefined || value.length === bytes * 2)
  && value.length % 2 === 0 && /^[\da-f]*$/i.test(value)

function shareTarget(difficulty) {
  if (typeof difficulty !== 'number' || !Number.isFinite(difficulty) || difficulty <= 0) throw Error('Invalid pool difficulty')
  const [mantissa, power] = difficulty.toExponential().split('e')
  const fraction = mantissa.split('.')[1]?.length ?? 0
  const digits = BigInt(mantissa.replace('.', ''))
  const exponent = Number(power) - fraction
  const target = 1n << 224n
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

function hashWork({ index, cpuThreads }) {
  let work
  let scanning = false
  let sharesInFlight = false
  let hashes = 0
  let hashesAt = Date.now()

  function scan() {
    const shares = []
    for (let count = 0; count < 2048 && work.nonce <= lastNonce; count++) {
      work.header.writeUInt32LE(work.nonce, 76)
      const digest = doubleSha(work.header)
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

function mine({ host, port, address, cpuThreads = 1 }) {
  const socket = createConnection({ host, port })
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
    if (!current || target === undefined || !authorized || phase === 'failed') return
    clearTimeout(timeout)
    const extraNonce2 = extraNonce2Counter.toString(16).padStart(extraNonce2Bytes * 2, '0')
    extraNonce2Counter = BigInt.asUintN(extraNonce2Bytes * 8, extraNonce2Counter + 1n)
    work = { ...createWork(current, extraNonce1, extraNonce2), extraNonce2, generation: ++generation }
    exhausted.clear()
    if (!hashers.length) {
      try {
        for (let index = 0; index < cpuThreads; index++) {
          const hasher = new Worker(__filename, { workerData: { role: 'hash', index, cpuThreads } })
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
    for (const hasher of hashers) hasher.postMessage({ type: 'work', generation, header: work.header, target })
    update()
  }

  function handleHashResult(index, message) {
    if (phase !== 'mining') return
    if (message.type === 'shares') hashers[index].postMessage({ type: 'shares-handled' })
    if (message.generation !== generation) return
    if (message.type === 'shares') {
      for (const { nonce, value } of message.shares) {
        if (submitting >= maxPendingShares) break
        if (value > target) continue
        submitting++
        send('mining.submit', [address, work.id, work.extraNonce2, work.time, nonce.toString(16).padStart(8, '0')], reply => {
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
      target = shareTarget(message.params?.[0])
      if (!work) installWork()
      else for (const hasher of hashers) hasher.postMessage({ type: 'target', generation, target })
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
  socket.once('connect', () => {
    arm('Altbase Stratum did not send a mining job')
    send('mining.subscribe', ['AltbaseWallet/CPU'], reply => {
      const [, first, size] = Array.isArray(reply.result) ? reply.result : []
      if (!hex(first) || first.length === 0 || first.length > 32 || !Number.isInteger(size) || size < 1 || size > 16) {
        return fail('Altbase Stratum subscription failed')
      }
      extraNonce1 = first
      extraNonce2Bytes = size
      extraNonce2Counter = BigInt('0x' + randomBytes(size).toString('hex'))
      send('mining.authorize', [address, 'x'], authorization => {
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
  if (workerData.role === 'hash') hashWork(workerData)
  else mine(workerData)
}
module.exports = { createWork, doubleSha, shareTarget }
