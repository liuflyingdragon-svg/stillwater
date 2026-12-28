import { VERSION, SCARE_AT, STRIKE, LIGHTS, VESSELS, ADJ, NOUN, WORDS, WISHES, NOTES, LOTUSES, FLOWER_MAX, FLOWER_LIFE, NEAR, shoreR } from './config.js'
import * as audio from './audio.js'
import { render, toWorld, burst, explode, shake, drawVessel, cam } from './scene.js'
import { connect } from './net.js'
import { checkBoom, unlock } from './admin.js'

const $ = id => document.getElementById(id)
const pick = n => Math.floor(Math.random() * n)
const store = {
  get (k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
  set (k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
}

// --- Who am I, and which pond is this? --------------------------------------
const secret = /^#pond=([a-z0-9]{16,64})$/.exec(location.hash)?.[1] || null
const gardenKey = 'stillwater:garden:' + (secret || 'open')
addEventListener('hashchange', () => location.reload())

const isIdx = (v, n) => Number.isInteger(v) && v >= 0 && v < n
const saved = store.get('stillwater:me', {})
const look = {
  v: isIdx(saved.v, VESSELS.length) ? saved.v : 0,
  c: isIdx(saved.c, LIGHTS.length) ? saved.c : pick(LIGHTS.length),
  n: [pick(ADJ.length), pick(NOUN.length)]
}
const nameOf = ([a, b]) => `${ADJ[a]} ${NOUN[b]}`

const spawn = Math.random() * 6.283
const boat = o => ({ x: 0, y: 0, a: 0, vx: 0, vy: 0, rest: 0, phase: Math.random() * 6, v: 0, c: 3, name: '', ...o })
const me = boat({ x: Math.cos(spawn) * 190, y: Math.sin(spawn) * 190, a: spawn + 2, v: look.v, c: look.c })
const world = { me, peers: new Map(), dummies: new Map(), flowers: new Map(), ripples: [], lanterns: [], entered: false }
let net = null

// --- Welcome screen ---------------------------------------------------------
function choices (el, n, key, fill) {
  for (let i = 0; i < n; i++) {
    const b = document.createElement('button')
    b.type = 'button'
    fill(b, i)
    b.onclick = () => { look[key] = me[key] = i; sync(); paintVessels() }
    el.append(b)
  }
  const sync = () => {
    [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', i === look[key]))
    store.set('stillwater:me', { v: look.v, c: look.c })
  }
  sync()
}
const previews = []
const paintVessels = () => previews.forEach((x, i) => {
  x.setTransform(1.9, 0, 0, 1.9, 80, 44)
  x.clearRect(-50, -30, 100, 60)
  drawVessel(x, i, LIGHTS[look.c][1])
})
choices($('vessels'), VESSELS.length, 'v', (b, i) => {
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 88
  c.style.cssText = 'width:80px;height:44px;display:block'
  previews.push(c.getContext('2d'))
  b.append(c)
  b.ariaLabel = b.title = VESSELS[i]
})
choices($('lights'), LIGHTS.length, 'c', (b, i) => {
  b.style.setProperty('--c', LIGHTS[i][1])
  b.ariaLabel = b.title = LIGHTS[i][0]
})
paintVessels()
const showName = () => { $('name').textContent = nameOf(look.n) }
showName()
$('reroll').onclick = () => { look.n = [pick(ADJ.length), pick(NOUN.length)]; showName() }
if (secret) {
  $('private').hidden = true
  $('enter').textContent = 'Drift into the private pond'
}
$('private').onclick = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  location.hash = 'pond=' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
}
$('enter').onclick = enter

// --- Garden: carried between visitors, stored by all of them ----------------
function addFlower (f, fresh) {
  const [id, x, y, k, t] = Array.isArray(f) ? f : []
  const now = Date.now()
  if (typeof id !== 'string' || !/^[a-z0-9]{6,12}$/.test(id) || world.flowers.has(id)) return
  if (![x, y, t].every(Number.isFinite) || !isIdx(k, 10)) return
  if (Math.hypot(x, y) > shoreR(Math.atan2(y, x)) - 30 || t > now + 120e3 || t < now - FLOWER_LIFE) return
  world.flowers.set(id, { id, x, y, k, t: Math.min(t, now) })
  if (fresh) ripple(x, y, 70)
  if (world.flowers.size > FLOWER_MAX) {
    const oldest = [...world.flowers.values()].reduce((a, b) => a.t < b.t ? a : b)
    world.flowers.delete(oldest.id)
  }
  saveSoon()
}
let saving
function saveSoon () {
  clearTimeout(saving)
  saving = setTimeout(() => store.set(gardenKey, packGarden()), 800)
}
const packGarden = () => [...world.flowers.values()].map(f => [f.id, Math.round(f.x), Math.round(f.y), f.k, f.t])
const plant = (x, y, k) => {
  const f = [Math.random().toString(36).slice(2, 10).padEnd(8, '0'), Math.round(x), Math.round(y), k, Date.now()]
  addFlower(f, true)
  net?.send.lily(f)
}
const garden = store.get(gardenKey, [])
if (Array.isArray(garden)) garden.forEach(f => addFlower(f))

// --- Things that happen on the water ----------------------------------------
function ripple (x, y, size = 60, color = '#dcebe2', alpha = .5, delay = 0) {
  if (world.ripples.length < 220) world.ripples.push({ x, y, size, color, alpha, age: -delay, life: 2 + size / 90 })
}
const loud = o => Math.max(0, 1 - Math.hypot(o.x - me.x, o.y - me.y) / 1100) ** 1.5
function hearNote (b, i) {
  audio.sing(i, loud(b))
  for (let k = 0; k < 3; k++) ripple(b.x, b.y, 80 + i * 22, LIGHTS[b.c][1], .85, k * .22)
  // Great lotuses remember what is sung beside them, and sing it back.
  for (const l of LOTUSES) {
    if (Math.hypot(l.x - b.x, l.y - b.y) > 330) continue
    setTimeout(() => { audio.sing(i, loud(l) * .5, 2); ripple(l.x, l.y, 190, '#ffb6a0', .7) }, 2600)
  }
}
function speak (b, i) { b.word = WORDS[i]; b.wordEnd = Date.now() + 5000 }
function launch (x, y, i) { if (world.lanterns.length < 40) world.lanterns.push({ x, y, text: WISHES[i], t: Date.now() }) }

// Boats that go boom come back, good as new, a few seconds later.
function pop (id, small) {
  const mine = id === net?.id
  const b = mine ? me : world.peers.get(id) || world.dummies.get(id)
  if (!b || b.gone) return
  b.gone = Date.now() + 3800
  b.hit = false
  explode(b.x, b.y, LIGHTS[b.c][1], small)
  for (let k = 0; k < 7; k++) ripple(b.x, b.y, 220 + k * 70, k % 2 ? '#c58bff' : '#8a3dff', 1, k * .09)
  const force = mine ? 1 : Math.max(.25, loud(b))
  audio.boom(force)
  shake(force)
  if (!mine) return
  // Just for the unlucky captain: a dark, quiet moment... and then.
  world.scare = Date.now()
  hint('', 0)
  setTimeout(() => { audio.screech(); shake(1.5) }, SCARE_AT)
  setTimeout(hint, 2700, 'It was only a duck. A new boat is on its way…', 5000)
}
// Air support: jets cross the pond and every boat but the keeper's goes up.
function strike (keeper) {
  if (world.strike && Date.now() - world.strike.t < 6000) return
  world.strike = { t: Date.now(), x: me.x, y: me.y }
  audio.jets(STRIKE.over / 1000)
  const mine = keeper === net?.id || !net
  hint(mine ? 'Air support is on its way' : 'Do you hear that?', 3000)
  const targets = [...world.peers.keys(), ...world.dummies.keys(), ...(mine ? [] : [net.id])].filter(id => id !== keeper)
  for (const id of targets) {
    const b = id === net?.id ? me : world.peers.get(id) || world.dummies.get(id)
    b.hit = true
    const lag = Math.max(-700, Math.min(700, (b.x - me.x) / STRIKE.speed * 1000))
    setTimeout(() => { b.hit = false; pop(id, true) }, STRIKE.over + lag)
  }
}
function refloat (b) {
  if (!b.gone || Date.now() < b.gone) return
  b.gone = 0
  if (b === me) {
    const a = Math.random() * 6.283
    Object.assign(me, { x: Math.cos(a) * 190, y: Math.sin(a) * 190, vx: 0, vy: 0, rest: 0 })
  } else Object.assign(b, { x: b.tx, y: b.ty, rest: 0 })
  ripple(b.x, b.y, 120, LIGHTS[b.c][1], .8)
}

// The keeper's secret: open the game with ?boss, type "boom", or tap the boat count five times.
// Typing "airstrike" calls in the jets.
let sign = null
let armed = false
async function isKeeper () {
  if (sign) return true
  const code = store.get('stillwater:keeper', null) || prompt('Keeper’s code:')
  if (!code) return false
  try {
    sign = await unlock(code)
    store.set('stillwater:keeper', code)
    for (const k of ['explode', 'strike', 'dummies']) $(k).hidden = false
    return true
  } catch {
    try { localStorage.removeItem('stillwater:keeper') } catch {}
    hint('The pond doesn’t recognise that code', 4000)
    return false
  }
}
// The signature names this pond and the one boat to spare, so it is no use anywhere else.
const everyone = `all|${secret || 'open'}|`
async function callStrike () {
  if (!await isKeeper() || $('strike').disabled) return
  cooldown($('strike'), 7000)
  const m = await sign(everyone + (net?.id || ''))
  net?.send.boom(m)
  on.boom(m)
}
$('strike').onclick = callStrike
async function toggleBoom () {
  if (!await isKeeper()) return
  armed = !armed
  $('explode').setAttribute('aria-pressed', armed)
  $('explode').textContent = armed ? 'Stop exploding' : 'Explode'
  pond.style.cursor = armed ? 'crosshair' : ''
  hint(armed ? 'Boom mode is on. Click any boat, even yours' : 'Boom mode is off. Peace returns', 3500)
}
$('strike').hidden = $('explode').hidden = !store.get('stillwater:keeper', null) && !new URLSearchParams(location.search).has('boss')
$('explode').onclick = toggleBoom
// Ten practice boats. They exist only on the keeper's own screen.
$('dummies').onclick = () => {
  const on = !world.dummies.size
  if (on) {
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.283
      const r = i % 2 ? 300 : 170
      const x = me.x + Math.cos(a) * r
      const y = me.y + Math.sin(a) * r * .8
      world.dummies.set('test' + i, boat({ x, y, tx: x, ty: y, hx: x, hy: y, a, v: i % 3, c: i % LIGHTS.length, name: `Test boat ${i + 1}` }))
    }
    if (!armed) toggleBoom()
  } else world.dummies.clear()
  $('dummies').textContent = on ? 'Remove test boats' : 'Add test boats'
  $('dummies').setAttribute('aria-pressed', on)
}
function moveDummies (now) {
  for (const b of world.dummies.values()) {
    const t = now / 1000 % 1e5 * .35 + b.phase
    b.tx = b.hx + Math.cos(t) * 26
    b.ty = b.hy + Math.sin(t) * 26
    if (!b.gone) Object.assign(b, { x: b.tx, y: b.ty, a: t + 1.57 })
  }
}
async function boomAt (x, y) {
  let best = null
  let close = 55
  for (const [id, b] of [...world.peers, ...world.dummies]) {
    const d = Math.hypot(b.x - x, b.y - y)
    if (d < close && !b.gone) { close = d; best = id }
  }
  if (world.dummies.has(best)) return pop(best)
  if (!best && !me.gone && Math.hypot(me.x - x, me.y - y) < 40) best = net?.id
  if (!best || !net) return
  const m = await sign(best)
  net.send.boom(m)
  on.boom(m)
}

// --- Network ----------------------------------------------------------------
const on = {
  here (d, id) {
    if (!d || !isIdx(d.v, VESSELS.length) || !isIdx(d.c, LIGHTS.length)) return
    if (!Array.isArray(d.n) || !isIdx(d.n[0], ADJ.length) || !isIdx(d.n[1], NOUN.length)) return
    const p = place(d.p)
    if (!p) return
    const old = world.peers.get(id)
    world.peers.set(id, Object.assign(old || boat({ x: p.x, y: p.y, a: p.a, near: 0 }), { v: d.v, c: d.c, name: nameOf(d.n), tx: p.x, ty: p.y, ta: p.a }))
    if (!old) {
      for (let k = 0; k < 4; k++) ripple(p.x, p.y, 150, LIGHTS[d.c][1], .8, k * .3)
      audio.sing(3, .25)
    }
    showStatus()
  },
  pos (d, id) {
    const b = world.peers.get(id)
    const p = place(d)
    if (b && p) Object.assign(b, { tx: p.x, ty: p.y, ta: p.a })
  },
  sing (d, id) { const b = world.peers.get(id); if (b && isIdx(d, NOTES.length)) hearNote(b, d) },
  word (d, id) { const b = world.peers.get(id); if (b && isIdx(d, WORDS.length)) speak(b, d) },
  wish (d, id) { const b = world.peers.get(id); if (b && isIdx(d, WISHES.length)) launch(b.x, b.y, d) },
  lily (d) { addFlower(d, true) },
  async boom (d) {
    const id = await checkBoom(d)
    if (id?.startsWith(everyone)) strike(id.slice(everyone.length))
    else if (id) pop(id)
  },
  garden (d) {
    if (!Array.isArray(d)) return
    d.slice(0, FLOWER_MAX).forEach(f => addFlower(f))
    // If theirs already covers everything we have, there is no need to send ours.
    if (d.length >= world.flowers.size) { clearTimeout(sharing); sharing = null }
  }
}
let sharing = null
function shareGarden (send) {
  sharing ??= setTimeout(() => {
    sharing = null
    if (world.flowers.size) send.garden(packGarden())
  }, 400 + Math.random() * 2200)
}
function place (d) {
  if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite)) return null
  const [x, y, a] = d
  return Math.hypot(x, y) < 1900 ? { x, y, a } : null
}
const myPlace = () => [Math.round(me.x), Math.round(me.y), Math.round(me.a * 100) / 100]
const hello = () => ({ v: look.v, c: look.c, n: look.n, p: myPlace() })

async function goOnline () {
  try {
    net = await connect(secret, {
      on,
      hello,
      join (id, send) {
        send.here(hello(), id)
        shareGarden(send)
      },
      leave (id) { world.peers.delete(id); showStatus() }
    })
    let last = ''
    setInterval(() => {
      const p = myPlace()
      const key = p.join()
      if (key !== last) net.send.pos(p)
      last = key
    }, 120)
  } catch (e) {
    console.warn('Stillwater could not go online:', e)
    failed = true
  }
  showStatus()
}
let failed = false
let entered = 0
let outdated = false
function showStatus () {
  const n = world.peers.size
  const r = net?.routes()
  const reach = r && (r.quick || r.web)
  $('status').textContent = n
    ? `${n + 1} boats on the water`
    : failed || (!reach && Date.now() - entered > 10000)
      ? 'You’re drifting alone. The network can’t be reached right now.'
      : reach ? 'Yours is the only boat here for now. Others can drift in any time.' : 'Finding other boats…'
  $('routes').textContent = outdated
    ? 'A new version is ready. Refresh the page to get it.'
    : n || !r ? '' : `${secret ? 'Private pond ' + secret.slice(-4) : 'Open pond'} · version ${VERSION} · relay A ${r.quick ? 'ready' : 'waiting'} · relay B ${r.web ? 'ready' : 'waiting'}`
}

// Browsers can hold on to old files, and two versions may not see each other.
const FILES = ['./', 'style.css', ...['main', 'config', 'net', 'relay', 'admin', 'scene', 'audio'].map(f => `js/${f}.js`)]
async function checkVersion () {
  try {
    const r = await fetch('version.txt', { cache: 'no-store' })
    const latest = (await r.text()).trim()
    if (!r.ok || !/^\d{1,6}$/.test(latest) || latest === VERSION) return
    if (world.entered || sessionStorage.getItem('stillwater:tried') === latest) { outdated = world.entered; return showStatus() }
    sessionStorage.setItem('stillwater:tried', latest)
    await Promise.all(FILES.map(f => fetch(f, { cache: 'reload' })))
    if (!world.entered) location.reload()
  } catch {}
}
checkVersion()
setInterval(checkVersion, 90e3)

// --- Controls ---------------------------------------------------------------
const keys = new Set()
let typed = ''
let taps = []
$('status').addEventListener('click', () => {
  const now = Date.now()
  taps = [...taps.filter(t => now - t < 2500), now]
  if (taps.length === 5) { taps = []; toggleBoom() }
})
let pointer = null
const pond = $('pond')
pond.addEventListener('pointerdown', e => {
  closeMenu()
  if (!world.entered) return
  pointer = { x: e.clientX, y: e.clientY }
  pond.setPointerCapture(e.pointerId)
  const w = toWorld(e.clientX, e.clientY)
  if (armed) boomAt(w.x, w.y)
  ripple(w.x, w.y, 36)
})
pond.addEventListener('pointermove', e => { if (pointer) pointer = { x: e.clientX, y: e.clientY } })
for (const n of ['pointerup', 'pointercancel']) pond.addEventListener(n, () => { pointer = null })
const DIRS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] }
addEventListener('keydown', e => {
  if (!world.entered || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.code === 'Escape') return closeMenu()
  if (!e.repeat) typed = (typed + e.key.toLowerCase()).slice(-9)
  if (typed === 'airstrike') { typed = ''; keys.clear(); callStrike(); return }
  if (DIRS[e.code]) {
    if (!$('menu').hidden) return
    keys.add(e.code)
    return e.preventDefault()
  }
  if (e.repeat) return
  if (typed.endsWith('boom')) { typed = ''; keys.clear(); toggleBoom(); return }
  const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)
  if (digit) sing(digit[1] - 1)
  else if (e.code === 'KeyF') lily()
  else if (e.code === 'KeyE') openMenu('wish')
  else if (e.code === 'KeyQ') openMenu('say')
})
addEventListener('keyup', e => keys.delete(e.code))
addEventListener('blur', () => { keys.clear(); pointer = null })

const stones = NOTES.map((_, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = i + 1
  b.ariaLabel = `Note ${i + 1}`
  // Sing on press for a snappy feel; click still covers keyboards and screen readers.
  b.onpointerdown = () => sing(i)
  b.onclick = e => { if (e.detail === 0) sing(i) }
  $('stones').append(b)
  return b
})
let lastNote = 0
function sing (i) {
  const now = performance.now()
  if (now - lastNote < 90) return
  lastNote = now
  hearNote(me, i)
  net?.send.sing(i)
  stones[i].classList.add('rung')
  setTimeout(() => stones[i].classList.remove('rung'), 160)
  learned('sing')
}
function cooldown (btn, ms) { btn.disabled = true; setTimeout(() => { btn.disabled = false }, ms) }
function lily () {
  if ($('lily').disabled) return
  // Find open water just beside the boat.
  for (let i = 0; i < 24; i++) {
    const a = me.a + 1.6 + i * 2.4
    const r = 58 + i * 4
    const x = me.x + Math.cos(a) * r
    const y = me.y + Math.sin(a) * r
    if (Math.hypot(x, y) > shoreR(Math.atan2(y, x)) - 40) continue
    if (LOTUSES.some(l => Math.hypot(l.x - x, l.y - y) < 105)) continue
    if ([...world.flowers.values()].some(f => Math.hypot(f.x - x, f.y - y) < 40)) continue
    plant(x, y, pick(5))
    audio.sing(pick(3), .3)
    cooldown($('lily'), 4000)
    return learned('lily')
  }
  hint('This water is already full of flowers. Try a little further on.', 5000)
}
$('lily').onclick = lily

let openKind = null
let opener = null
function openMenu (kind) {
  if (openKind === kind) return closeMenu()
  if ($(kind).disabled) return
  openKind = kind
  opener = $(kind)
  const list = kind === 'wish' ? WISHES : WORDS
  $('menu').replaceChildren(...list.map((label, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.role = 'menuitem'
    b.textContent = label
    b.onclick = () => {
      if (kind === 'wish') { launch(me.x, me.y, i); net?.send.wish(i); cooldown($('wish'), 8000) }
      else { speak(me, i); net?.send.word(i); cooldown($('say'), 1500) }
      closeMenu()
    }
    return b
  }))
  $('menu').hidden = false
  $('menu').firstChild.focus()
}
function closeMenu () {
  if (!openKind) return
  $('menu').hidden = true
  openKind = null
  opener.focus({ preventScroll: true })
}
$('menu').addEventListener('keydown', e => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.code]
  if (!step) return
  e.preventDefault()
  const items = [...$('menu').children]
  items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus()
})
$('wish').onclick = () => openMenu('wish')
$('say').onclick = () => openMenu('say')
$('sound').onclick = () => {
  audio.setOn(!audio.on)
  $('sound').textContent = audio.on ? 'Sound on' : 'Sound off'
  $('sound').setAttribute('aria-pressed', audio.on)
}
const inviteLink = location.origin + location.pathname + location.hash
$('invite').onclick = async () => {
  try {
    await navigator.clipboard.writeText(inviteLink)
    $('invite').textContent = 'Link copied'
    setTimeout(() => { $('invite').textContent = 'Copy invite link' }, 2000)
  } catch { prompt('Copy this link to invite someone:', inviteLink) }
}

// --- Gentle hints, one at a time --------------------------------------------
const touch = matchMedia('(pointer:coarse)').matches
const LESSONS = [
  ['move', touch ? 'Hold a finger on the water to drift' : 'Hold the mouse on the water to drift, or use the arrow keys'],
  ['sing', touch ? 'Tap a stone to sing' : 'Tap a stone, or press 1 to 6, to sing'],
  ['lily', 'Plant a lily. The next visitors will find it here'],
  ['rest', 'Now let go, stay still, and breathe with the light']
]
let lesson = -1
let hintTimer
function hint (s, ms) {
  clearTimeout(hintTimer)
  const el = document.createElement('span')
  el.textContent = s
  $('hint').replaceChildren(el)
  if (ms) hintTimer = setTimeout(() => { el.style.opacity = 0; hintTimer = setTimeout(nextHint, 1000) }, ms)
}
function nextHint () { if (LESSONS[lesson]) hint(LESSONS[lesson][1]); else $('hint').replaceChildren() }
function learned (k) {
  if (LESSONS[lesson]?.[0] !== k) return
  lesson++
  clearTimeout(hintTimer)
  if (LESSONS[lesson]) hintTimer = setTimeout(nextHint, 1800)
  else hint('That’s everything. Stay as long as you like', 6000)
}

// --- The tide ---------------------------------------------------------------
function enter () {
  if (world.entered) return
  world.entered = true
  me.name = nameOf(look.n)
  document.body.classList.remove('ashore')
  document.activeElement?.blur()
  audio.start()
  ripple(me.x, me.y, 160)
  lesson = 0
  nextHint()
  entered = Date.now()
  showStatus()
  setInterval(showStatus, 1000)
  goOnline()
}

function moveMe (dt) {
  if (me.gone) return
  let ax = 0
  let ay = 0
  for (const k of keys) { ax += DIRS[k][0]; ay += DIRS[k][1] }
  if (pointer) {
    const w = toWorld(pointer.x, pointer.y)
    const d = Math.hypot(w.x - me.x, w.y - me.y)
    if (d > 24) { const f = Math.min(1, d / 150) / d; ax = (w.x - me.x) * f; ay = (w.y - me.y) * f }
  }
  const len = Math.hypot(ax, ay)
  if (len > 1) { ax /= len; ay /= len }
  me.vx += ax * 190 * dt
  me.vy += ay * 190 * dt
  const drag = Math.exp(-dt * 1.25)
  me.vx *= drag
  me.vy *= drag
  me.x += me.vx * dt
  me.y += me.vy * dt
  // The bank turns boats away softly.
  const r = Math.hypot(me.x, me.y)
  const max = shoreR(Math.atan2(me.y, me.x)) - 60
  if (r > max) {
    const nx = me.x / r
    const ny = me.y / r
    const out = me.vx * nx + me.vy * ny
    me.x = nx * max
    me.y = ny * max
    if (out > 0) { me.vx -= nx * out * 1.3; me.vy -= ny * out * 1.3 }
  }
  for (const l of LOTUSES) {
    const d = Math.hypot(me.x - l.x, me.y - l.y) || 1
    if (d < 105) { me.vx += (me.x - l.x) / d * 240 * dt; me.vy += (me.y - l.y) / d * 240 * dt }
  }
  const sp = Math.hypot(me.vx, me.vy)
  if (sp > 8) turn(me, Math.atan2(me.vy, me.vx), dt * 2.5)
  if (len > 0) learned('move')
  if (me.rest > 7) learned('rest')
  settle(me, sp, dt, len > 0)
}
function turn (b, to, k) { b.a += Math.atan2(Math.sin(to - b.a), Math.cos(to - b.a)) * Math.min(1, k) }
function settle (b, speed, dt, steering) {
  b.rest = speed < 7 && !steering ? b.rest + dt : 0
  b.wake = (b.wake || 0) + speed * dt
  if (b.wake > 34) { b.wake = 0; ripple(b.x, b.y, 40, '#dcebe2', .35) }
}

let prev = performance.now()
function frame (ts) {
  const dt = Math.min(.05, Math.max(0, (ts - prev) / 1000))
  prev = ts
  for (const b of [me, ...world.peers.values(), ...world.dummies.values()]) refloat(b)
  moveDummies(Date.now())
  if (world.entered) moveMe(dt)
  else { me.x += dt * 5; me.y -= dt * 2 }

  for (const [id, b] of world.peers) {
    const k = 1 - Math.exp(-dt * 4)
    const dx = (b.tx - b.x) * k
    const dy = (b.ty - b.y) * k
    b.x += dx
    b.y += dy
    turn(b, b.ta, k)
    settle(b, dt ? Math.hypot(dx, dy) / dt : 0, dt, false)
    // Two boats that rest side by side grow a glowing lily between them.
    // Only one of the pair plants it, so it appears exactly once.
    const near = Math.hypot(b.x - me.x, b.y - me.y) < NEAR && b.rest > 1 && me.rest > 1
    b.near = near ? b.near + dt : Math.min(b.near, 0)
    if (b.near > 15) {
      b.near = -90
      if (net && net.id < id) plant((b.x + me.x) / 2, (b.y + me.y) / 2, 5 + pick(5))
    }
  }

  const boats = [...world.peers.values(), ...(world.entered ? [me] : [])]
  for (const l of LOTUSES) {
    const n = boats.filter(b => Math.hypot(b.x - l.x, b.y - l.y) < 260).length
    l.open += ([.08, .5][n] ?? 1) * dt * .4 - l.open * dt * .4
    if (l.open > .9 && !l.full) {
      l.full = true
      burst(l.x, l.y, 45)
      ;[0, 2, 3, 5].forEach((i, k) => setTimeout(() => audio.sing(i, loud(l) * .6), k * 260))
    }
    if (l.open < .6) l.full = false
  }
  if (me.rest > 6 && Math.random() < dt * .7) burst(me.x + (Math.random() - .5) * 260, me.y + (Math.random() - .5) * 220, 1)

  render(world, Date.now(), dt)
  requestAnimationFrame(frame)
}
cam.x = me.x
cam.y = me.y
requestAnimationFrame(frame)

if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') window.stillwater = { world, get net () { return net } }
