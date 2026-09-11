import { Transform } from 'node:stream'
import { StringDecoder } from 'node:string_decoder'

// Keep the upstream output and add generic statistics understood by existing
// wallet hosts. A submission message is never treated as an accepted block.
export const nonsenseOutput = (options: {
  prefix?: string
  normalizeHashrate?: boolean
  announceReady?: boolean
  onHashrate?: (hashrate: number) => void
} = {}) => {
  const decoder = new StringDecoder('utf8')
  let pending = ''
  let announcedReady = false
  const normalize = (line: string) => {
    let extra = ''
    const match = line.match(/Current hash rate is\s+(\d+(?:\.\d+)?)\s+(Khash\/s|H\/s)/i)
    const rate = match ? Number(match[1]) * (match[2]!.toLowerCase() === 'khash/s' ? 1000 : 1) : null
    if (rate !== null && Number.isFinite(rate)) {
      options.onHashrate?.(rate)
      if (options.normalizeHashrate !== false) extra += `Hashrate: ${rate} H/s\n`
    }
    if (options.announceReady !== false && !announcedReady && ((rate !== null && rate > 0) || /Found block [a-f0-9]{64}/.test(line))) {
      announcedReady = true
      extra += 'Mining started: Nonsense CPU worker is hashing\n'
    }
    return (options.prefix || '') + line + '\n' + extra
  }
  return new Transform({
    transform(chunk, _encoding, callback) {
      pending += decoder.write(chunk)
      let newline
      while ((newline = pending.indexOf('\n')) >= 0) {
        this.push(normalize(pending.slice(0, newline).replace(/\r$/, '')))
        pending = pending.slice(newline + 1)
      }
      if (pending.length > 256 * 1024) { this.push(pending); pending = '' }
      callback()
    },
    flush(callback) {
      pending += decoder.end()
      if (pending) this.push(normalize(pending))
      callback()
    },
  })
}
