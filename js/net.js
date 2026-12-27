// Networking. Players connect directly over WebRTC wherever they can; public relays
// only introduce them. Anyone who cannot be reached directly goes via relay.js.
import { APP_ID } from './config.js'
import { openRelay } from './relay.js'

const LIB = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm'
const CHANNELS = ['here', 'pos', 'sing', 'word', 'wish', 'lily', 'garden', 'boom']
const BEACON = 4000
const GONE = 14000

export async function connect (secret, { on, join, leave, hello }) {
  const direct = new Set()
  const relayed = new Map() // id -> when we last heard from them
  const actions = {}
  let id = [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('')
  let relay = null
  let socketsOpen = () => false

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

  // Positions are only worth sending four times a second over the backup route.
  let pos = null
  setInterval(() => { if (pos && relayed.size) relay?.publish({ i: id, c: 'pos', d: pos }); pos = null }, 250)

  const send = {}
  for (const name of CHANNELS) {
    send[name] = (data, target) => {
      if (!target || direct.has(target)) actions[name]?.send(data, target ? { target } : undefined).catch(() => {})
      if (target ? relayed.has(target) : relayed.size) {
        if (name === 'pos') pos = data
        else relay?.publish({ i: id, c: name, d: data, ...(target && { t: target }) })
      }
    }
  }

  function receive (m) {
    if (!m || typeof m.i !== 'string' || !/^\w{8,40}$/.test(m.i)) return
    if (m.i === id || direct.has(m.i) || (m.t && m.t !== id)) return
    if (m.c === 'bye') { if (relayed.delete(m.i)) leave(m.i); return }
    if (!CHANNELS.includes(m.c) || !allowed(m.i)) return
    const isNew = !relayed.has(m.i)
    if (isNew && (m.c !== 'here' || relayed.size >= 40)) return
    relayed.set(m.i, Date.now())
    on[m.c](m.d, m.i)
    if (isNew) join(m.i, send)
  }

  async function goDirect () {
    const { joinRoom, scale, getRelaySockets } = await import(LIB)
    const room = joinRoom({
      appId: APP_ID,
      identity: 'none', // a fresh, unlinkable identity on every visit
      use: [scale({ maxDirectPeers: 8 })],
      relayConfig: { warnOnRelayFailure: false },
      ...(secret && { password: secret })
    }, secret ? 'private' : 'the-pond')
    socketsOpen = () => Object.values(getRelaySockets()).some(s => s?.readyState === 1)
    for (const name of CHANNELS) {
      actions[name] = room.makeAction(name)
      actions[name].onMessage((data, { peerId }) => { if (allowed(peerId)) on[name](data, peerId) })
    }
    room.onError(e => console.info('Stillwater: no direct route to a player, using the backup.', e.code || e))
    room.onPeerLeave(({ peerId }) => { direct.delete(peerId); budget.delete(peerId); leave(peerId) })
    await room.ready
    id = (await room.getSelf()).peerId // Both routes must know us by the same name.
    room.onPeerJoin(({ peerId }) => { direct.add(peerId); relayed.delete(peerId); join(peerId, send) }, { replay: true })
    addEventListener('pagehide', () => room.leave())
  }

  let failed = 0
  await goDirect().catch(e => { failed++; console.warn('Stillwater: direct connections unavailable.', e) })
  await openRelay(secret, receive).then(r => { relay = r }).catch(e => { failed++; console.warn('Stillwater: backup route unavailable.', e) })
  if (failed === 2) throw new Error('No route to other players')

  const beacon = () => relay?.publish({ i: id, c: 'here', d: hello() })
  setTimeout(beacon, 1500)
  setInterval(() => {
    beacon()
    for (const [who, t] of relayed) if (Date.now() - t > GONE) { relayed.delete(who); budget.delete(who); leave(who) }
  }, BEACON)
  addEventListener('pagehide', () => relay?.publish({ i: id, c: 'bye' }))

  return { id, send, relayed, direct, online: () => socketsOpen() || !!relay?.online() }
}
