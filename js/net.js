// Peer-to-peer networking. Public relays only introduce browsers to each other;
// after that, everything goes directly between players over WebRTC.
import { APP_ID } from './config.js'

const LIB = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm'
const CHANNELS = ['here', 'pos', 'sing', 'word', 'wish', 'lily', 'garden']

export async function connect (secret, { on, join, leave }) {
  const { joinRoom, scale, getRelaySockets } = await import(LIB)
  const room = joinRoom({
    appId: APP_ID,
    identity: 'none', // a fresh, unlinkable identity on every visit
    use: [scale({ maxDirectPeers: 8 })],
    ...(secret && { password: secret })
  }, secret ? 'private' : 'the-pond')

  // Allow short bursts, then drop anything a peer sends too quickly.
  const budget = new Map()
  const allowed = id => {
    const now = performance.now()
    const b = budget.get(id) || { n: 40, t: now }
    b.n = Math.min(40, b.n + (now - b.t) * .02)
    b.t = now
    budget.set(id, b)
    return b.n >= 1 && b.n--
  }

  const send = {}
  for (const name of CHANNELS) {
    const action = room.makeAction(name)
    send[name] = (data, target) => action.send(data, target ? { target } : undefined).catch(() => {})
    action.onMessage((data, { peerId }) => { if (allowed(peerId)) on[name](data, peerId) })
  }
  room.onError(e => console.warn('Stillwater network:', e.code || e))
  room.onPeerLeave(({ peerId }) => { budget.delete(peerId); leave(peerId) })
  await room.ready
  const { peerId } = await room.getSelf()
  room.onPeerJoin(p => join(p.peerId, send), { replay: true })
  addEventListener('pagehide', () => room.leave())
  return {
    id: peerId,
    send,
    online: () => Object.values(getRelaySockets()).some(s => s?.readyState === 1)
  }
}
