// The backup route. Some networks refuse direct browser-to-browser connections,
// so players who cannot reach each other pass their messages through public MQTT
// brokers instead. Messages are tiny, and encrypted before they leave the browser.
import { APP_ID } from './config.js'

const LIB = 'https://cdn.jsdelivr.net/npm/mqtt@5.18.1/dist/mqtt.esm.js'
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']
const utf8 = new TextEncoder()
const hash = s => crypto.subtle.digest('SHA-256', utf8.encode(s))

export async function openRelay (secret, receive) {
  const seed = `${APP_ID}|${secret || 'open'}`
  const key = await crypto.subtle.importKey('raw', await hash('key|' + seed), 'AES-GCM', false, ['encrypt', 'decrypt'])
  const topic = 'stillwater/' + [...new Uint8Array(await hash('topic|' + seed))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('')
  const lib = await import(LIB)
  const { connect } = lib.connect ? lib : lib.default

  // Each message goes to every broker, so drop the copies.
  const seen = new Set()
  const clients = BROKERS.map(url => {
    const c = connect(url, { reconnectPeriod: 5000, connectTimeout: 8000, queueQoSZero: false })
    c.on('connect', () => c.subscribe(topic))
    c.on('error', () => {})
    c.on('message', async (_, bytes) => {
      if (bytes.length < 13 || bytes.length > 24000) return
      const tag = bytes.slice(0, 12).join()
      if (seen.has(tag)) return
      seen.add(tag)
      if (seen.size > 2000) seen.delete(seen.values().next().value)
      try {
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12))
        receive(JSON.parse(new TextDecoder().decode(plain)))
      } catch {} // Not one of ours.
    })
    return c
  })
  return {
    online: () => clients.some(c => c.connected),
    async publish (msg) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(JSON.stringify(msg))))
      const out = new Uint8Array(12 + body.length)
      out.set(iv)
      out.set(body, 12)
      for (const c of clients) if (c.connected) c.publish(topic, out)
    }
  }
}
