// How messages travel: through public MQTT brokers, which are quick, and public Nostr
// relays, which use the ordinary web port and so work on stricter networks.
// Messages are tiny, and encrypted before they leave the browser.
import { APP_ID } from './config.js'

const MQTT = 'https://cdn.jsdelivr.net/npm/mqtt@5.18.1/dist/mqtt.esm.js'
const CURVES = 'https://cdn.jsdelivr.net/npm/@noble/curves@1.9.7/secp256k1/+esm'
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']
const NOSTR = ['wss://relay.primal.net', 'wss://nos.lol', 'wss://relay.nostr.net']
const KIND = 21777 // Nostr's "ephemeral" range: relays pass these on without storing them.

const utf8 = new TextEncoder()
const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(s)))
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('')

async function overMqtt (topic, receive) {
  const lib = await import(MQTT)
  const { connect } = lib.connect ? lib : lib.default
  const clients = BROKERS.map(url => {
    const c = connect(url, { reconnectPeriod: 5000, connectTimeout: 8000, queueQoSZero: false })
    c.on('connect', () => c.subscribe('stillwater/' + topic))
    c.on('error', () => {})
    c.on('message', (_, bytes) => receive(bytes))
    return c
  })
  return {
    online: () => clients.some(c => c.connected),
    publish: bytes => clients.forEach(c => { if (c.connected) c.publish('stillwater/' + topic, bytes) })
  }
}

async function overNostr (topic, receive) {
  const { schnorr } = await import(CURVES)
  const secret = crypto.getRandomValues(new Uint8Array(32)) // Thrown away when the page closes.
  const pubkey = hex(schnorr.getPublicKey(secret))
  const sockets = {}
  const open = url => {
    const ws = sockets[url] = new WebSocket(url)
    ws.onopen = () => ws.send(JSON.stringify(['REQ', 'pond', { kinds: [KIND], '#x': [topic], since: Math.floor(Date.now() / 1000) - 60 }]))
    ws.onmessage = ({ data }) => {
      try {
        const [type, , event] = JSON.parse(data)
        if (type === 'EVENT' && event.pubkey !== pubkey) receive(Uint8Array.from(atob(event.content), c => c.charCodeAt(0)))
      } catch {}
    }
    ws.onclose = () => setTimeout(open, 8000, url)
  }
  NOSTR.forEach(open)
  return {
    online: () => Object.values(sockets).some(s => s.readyState === 1),
    async publish (bytes) {
      const e = { pubkey, created_at: Math.floor(Date.now() / 1000), kind: KIND, tags: [['x', topic]], content: btoa(String.fromCharCode(...bytes)) }
      const id = await hash(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))
      const msg = JSON.stringify(['EVENT', { ...e, id: hex(id), sig: hex(schnorr.sign(id, secret)) }])
      for (const s of Object.values(sockets)) if (s.readyState === 1) s.send(msg)
    }
  }
}

export async function openRelay (secret, receive) {
  const seed = `${APP_ID}|${secret || 'open'}`
  const key = await crypto.subtle.importKey('raw', await hash('key|' + seed), 'AES-GCM', false, ['encrypt', 'decrypt'])
  const topic = hex((await hash('topic|' + seed)).slice(0, 16))

  // The same message arrives by every route, so drop the copies.
  const seen = new Set()
  async function unpack (bytes) {
    if (bytes.length < 13 || bytes.length > 24000) return
    const tag = bytes.slice(0, 12).join()
    if (seen.has(tag)) return
    seen.add(tag)
    if (seen.size > 3000) seen.delete(seen.values().next().value)
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12))
      receive(JSON.parse(new TextDecoder().decode(plain)))
    } catch {} // Not one of ours.
  }

  const routes = {}
  for (const [name, start] of [['quick', overMqtt], ['web', overNostr]]) {
    start(topic, unpack).then(r => { routes[name] = r }).catch(e => console.warn('Stillwater: a relay route is unavailable.', e))
  }
  return {
    routes: () => ({ quick: !!routes.quick?.online(), web: !!routes.web?.online() }),
    async publish (msg, quickOnly = false) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(JSON.stringify(msg))))
      const out = new Uint8Array(12 + body.length)
      out.set(iv)
      out.set(body, 12)
      routes.quick?.publish(out)
      if (!quickOnly || !routes.quick?.online()) routes.web?.publish(out)
    }
  }
}
