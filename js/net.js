// Who is here, and passing messages between them. Everything goes through the public
// relays in relay.js. Browsers never connect to each other directly, because that
// would show players each other's IP addresses.
import { openRelay } from './relay.js'

const CHANNELS = ['here', 'pos', 'sing', 'word', 'wish', 'lily', 'garden', 'boom']
const BEACON = 4000
const GONE = 14000
const CROWD = 40

export async function connect (secret, { on, join, leave, hello }) {
  // A fresh, meaningless name on every visit.
  const id = [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('')
  const peers = new Map() // id -> when we last heard from them

  // Allow short bursts, then drop anything a peer sends too quickly.
  const budget = new Map()
  const allowed = from => {
    const now = performance.now()
    const b = budget.get(from) || { n: 40, t: now }
    b.n = Math.min(40, b.n + (now - b.t) * .02)
    b.t = now
    budget.set(from, b)
    return b.n >= 1 && b.n--
  }
  const forget = who => { budget.delete(who); if (peers.delete(who)) leave(who) }

  const relay = await openRelay(secret, m => {
    if (!m || typeof m.i !== 'string' || !/^\w{8,40}$/.test(m.i)) return
    if (m.i === id || (m.t && m.t !== id)) return
    if (m.c === 'bye') return forget(m.i)
    if (!CHANNELS.includes(m.c)) return
    const isNew = !peers.has(m.i)
    if (isNew && (m.c !== 'here' || peers.size >= CROWD)) return
    if (!allowed(m.i)) return
    peers.set(m.i, Date.now())
    on[m.c](m.d, m.i)
    if (isNew) join(m.i, send)
  })

  const send = {}
  for (const c of CHANNELS) {
    send[c] = (d, t) => { if (peers.size) relay.publish({ i: id, c, d, ...(t && { t }) }) }
  }
  // Only the newest position matters. The stricter relays get every third one.
  let pos = null
  let tick = 0
  send.pos = d => { pos = d }
  setInterval(() => {
    tick++
    if (!pos || !peers.size) return
    const everywhere = tick % 3 === 0
    relay.publish({ i: id, c: 'pos', d: pos }, !everywhere)
    if (everywhere) pos = null
  }, 200)

  const beacon = () => relay.publish({ i: id, c: 'here', d: hello() })
  for (const ms of [700, 1500, 2600]) setTimeout(beacon, ms)
  setInterval(() => {
    beacon()
    for (const [who, t] of peers) if (Date.now() - t > GONE) forget(who)
  }, BEACON)
  addEventListener('pagehide', () => relay.publish({ i: id, c: 'bye' }))

  return { id, send, peers, routes: relay.routes }
}
