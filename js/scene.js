import { SCARE_AT, STRIKE, LIGHTS, LOTUSES, SKY_MS, breath, shoreR, NEAR } from './config.js'

const TAU = Math.PI * 2
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches
const canvas = document.getElementById('pond')
const g = canvas.getContext('2d')
let W, H, Z, dpr
export const cam = { x: 0, y: 0 }

export function resize () {
  dpr = Math.min(devicePixelRatio || 1, 2)
  W = innerWidth
  H = innerHeight
  Z = Math.max(.72, Math.min(1.15, Math.min(W, H) / 780))
  canvas.width = W * dpr
  canvas.height = H * dpr
}
addEventListener('resize', resize)
resize()

export const toWorld = (sx, sy) => ({ x: (sx - W / 2) / Z + cam.x, y: (sy - H / 2) / Z + cam.y })

// Seeded randomness, so every player sees the same shoreline.
let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

const stars = Array.from({ length: 230 }, () => ({ x: rnd(), y: rnd(), r: .4 + rnd() ** 3 * 1.5, p: rnd() * TAU }))
const lake = new Path2D()
for (let i = 0; i <= 240; i++) {
  const a = i / 240 * TAU
  const r = shoreR(a)
  lake.lineTo(Math.cos(a) * r, Math.sin(a) * r)
}
lake.closePath()
const land = new Path2D('M-6000-6000H6000V6000H-6000z')
land.addPath(lake)
const trees = Array.from({ length: 420 }, () => {
  const a = rnd() * TAU
  const r = shoreR(a) + 70 + rnd() * 800
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, r: 40 + rnd() * 75, s: rnd() }
})
const reeds = Array.from({ length: 420 }, () => {
  const a = Math.floor(rnd() * 26) / 26 * TAU + rnd() * .11
  const r = shoreR(a) - rnd() * 42
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, h: 22 + rnd() * 36, p: rnd() * TAU, head: rnd() < .3 }
})
const koi = Array.from({ length: 16 }, (_, i) => {
  const a = rnd() * TAU
  const r = Math.sqrt(rnd()) * 1300
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, a: rnd() * TAU, p: rnd() * TAU, s: .75 + rnd() * .6, c: ['#e9713d', '#f3e6cf', '#e8a13c'][i % 3] }
})
const flies = []
const bits = []
const FLOWERS = ['#f7dfe0', '#f6f1df', '#f3b8b4', '#ffe0a3', '#c9e6f2']

// Glow sprites are far cheaper than canvas shadows.
const glows = {}
function glow (x, y, r, color, alpha) {
  let s = glows[color]
  if (!s) {
    s = glows[color] = document.createElement('canvas')
    s.width = s.height = 128
    const c = s.getContext('2d')
    const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [at, o] of [[0, 'ff'], [.2, '88'], [.5, '2a'], [1, '00']]) gr.addColorStop(at, color + o)
    c.fillStyle = gr
    c.fillRect(0, 0, 128, 128)
  }
  g.globalAlpha = alpha
  g.globalCompositeOperation = 'lighter'
  g.drawImage(s, x - r, y - r, r * 2, r * 2)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
}

// top, bottom, stars, aurora
const SKY = [
  [[40, 48, 78], [150, 88, 84], .35, 0], // dusk
  [[8, 28, 42], [13, 52, 62], 1, 0], // night
  [[6, 27, 40], [14, 62, 66], 1, 1], // aurora
  [[7, 25, 38], [16, 50, 62], .9, .2], // deep night
  [[48, 80, 98], [176, 122, 98], .15, 0] // dawn
]
const veil = document.createElement('canvas')
const vg = veil.getContext('2d')
const mix = (a, b, t) => a + (b - a) * t
function sky (now) {
  const p = (now % SKY_MS) / SKY_MS * SKY.length
  const i = Math.floor(p)
  const A = SKY[i]
  const B = SKY[(i + 1) % SKY.length]
  const x = p - i
  const t = x * x * (3 - 2 * x)
  const col = k => `rgb(${A[k].map((v, j) => Math.round(mix(v, B[k][j], t)))})`
  return { top: col(0), bot: col(1), stars: mix(A[2], B[2], t), aurora: mix(A[3], B[3], t) }
}

function reflections (s, t) {
  const gr = g.createLinearGradient(0, 0, 0, H)
  gr.addColorStop(0, s.top)
  gr.addColorStop(1, s.bot)
  g.fillStyle = gr
  g.fillRect(0, 0, W, H)

  // Painted tiny and stretched, which is both cheap and soft.
  if (s.aurora > .01) {
    const w = veil.width = Math.ceil(W / 8)
    const h = veil.height = Math.ceil(H / 8)
    vg.globalCompositeOperation = 'lighter'
    for (let b = 0; b < 3; b++) {
      const c = ['110,240,180', '90,215,215', '190,225,140'][b]
      for (let x = 0; x < w; x++) {
        const u = x * .032 + b * 2 - cam.x * .0004
        const y = h * (.2 + b * .22) + Math.sin(u + t * .13) * 9 + Math.sin(u * 2.7 - t * .1) * 3 - cam.y * .008
        const a = s.aurora * (.09 + .08 * Math.sin(u * 3 + t * .3))
        const tall = 24 + 7 * Math.sin(u * 5 + t * .2)
        const v = vg.createLinearGradient(0, y, 0, y + tall)
        v.addColorStop(0, `rgba(${c},0)`)
        v.addColorStop(.35, `rgba(${c},${a})`)
        v.addColorStop(1, `rgba(${c},0)`)
        vg.fillStyle = v
        vg.fillRect(x, y, 1, tall)
      }
    }
    g.globalCompositeOperation = 'lighter'
    g.imageSmoothingQuality = 'high'
    g.drawImage(veil, 0, 0, W, H)
    g.globalCompositeOperation = 'source-over'
  }

  g.fillStyle = '#f7f2df'
  const wrap = (v, m) => ((v % m) + m) % m
  for (const st of stars) {
    g.globalAlpha = s.stars * (calm ? .6 : .5 + .4 * Math.sin(t * .9 + st.p))
    const x = wrap(st.x * W - cam.x * .12, W) + (calm ? 0 : Math.sin(t * .7 + st.p) * 1.5)
    g.beginPath()
    g.ellipse(x, wrap(st.y * H - cam.y * .12, H), st.r * 1.5, st.r, 0, 0, TAU)
    g.fill()
  }
  // The moon, broken into strips by the water.
  const mx = W * .72 - cam.x * .1
  const my = H * .27 - cam.y * .1
  glow(mx, my, 230, '#f4ecd2', .3)
  g.globalAlpha = .82
  g.fillStyle = '#f7f0da'
  for (let i = -11; i <= 11; i++) {
    const y = i * 4
    const w = Math.sqrt(Math.max(0, 46 * 46 - y * y))
    const off = calm ? 0 : Math.sin(t * .9 + i * .42) * (1 + (i + 11) * .16)
    g.fillRect(mx - w + off, my + y, w * 2, 3.3)
  }
  g.globalAlpha = 1
}

function drawLand (t) {
  g.lineWidth = 90
  g.strokeStyle = 'rgba(150,190,170,.07)'
  g.stroke(lake)
  g.lineWidth = 34
  g.stroke(lake)
  g.fillStyle = '#0b2320'
  g.fill(land, 'evenodd')
  g.lineWidth = 5
  g.strokeStyle = '#1c3a33'
  g.stroke(lake)
  for (const tr of trees) {
    if (!seen(tr, 130)) continue
    g.fillStyle = tr.s < .5 ? '#0e2d28' : '#12362d'
    g.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + tr.s * 6
      g.moveTo(tr.x + Math.cos(a) * tr.r * .5 + tr.r * .5, tr.y + Math.sin(a) * tr.r * .5)
      g.arc(tr.x + Math.cos(a) * tr.r * .5, tr.y + Math.sin(a) * tr.r * .5, tr.r * .5, 0, TAU)
    }
    g.fill()
  }
  g.lineCap = 'round'
  for (const r of reeds) {
    if (!seen(r, 70)) continue
    const sway = Math.sin(t * .8 + r.p) * 5
    g.strokeStyle = '#41664f'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(r.x, r.y)
    g.quadraticCurveTo(r.x, r.y - r.h * .6, r.x + sway, r.y - r.h)
    g.stroke()
    if (r.head) {
      g.strokeStyle = '#8a6544'
      g.lineWidth = 5
      g.beginPath()
      g.moveTo(r.x + sway, r.y - r.h)
      g.lineTo(r.x + sway * 1.1, r.y - r.h - 9)
      g.stroke()
    }
  }
}

const seen = (o, m) => Math.abs(o.x - cam.x) < W / 2 / Z + m && Math.abs(o.y - cam.y) < H / 2 / Z + m

function drawKoi (boats, t, dt) {
  for (const k of koi) {
    // Curious, but polite: koi circle a resting boat without bumping it.
    let want = k.a + Math.sin(t * .35 + k.p) * .5
    let best = 420
    for (const b of boats) {
      const d = Math.hypot(b.x - k.x, b.y - k.y)
      if (d < best && b.rest > 2) {
        best = d
        want = Math.atan2(b.y - k.y, b.x - k.x) + (d < 110 ? 1.7 : .3)
      }
    }
    if (Math.hypot(k.x, k.y) > 1480) want = Math.atan2(-k.y, -k.x)
    k.a += Math.atan2(Math.sin(want - k.a), Math.cos(want - k.a)) * dt * .9
    k.x += Math.cos(k.a) * 26 * dt
    k.y += Math.sin(k.a) * 26 * dt
    if (!seen(k, 50)) continue
    const w = Math.sin(t * 4 + k.p)
    g.save()
    g.translate(k.x, k.y)
    g.rotate(k.a + w * .06)
    g.scale(k.s, k.s)
    g.globalAlpha = .6
    g.fillStyle = k.c
    g.beginPath()
    g.moveTo(21, 0)
    g.bezierCurveTo(14, -9, -8, -8, -20, w * 2)
    g.bezierCurveTo(-8, 8, 14, 9, 21, 0)
    g.moveTo(-17, w * 2)
    g.quadraticCurveTo(-27, w * 5 - 3, -35, w * 8 - 8)
    g.quadraticCurveTo(-30, w * 6, -35, w * 8 + 8)
    g.quadraticCurveTo(-27, w * 5 + 3, -17, w * 2)
    g.moveTo(7, 5)
    g.lineTo(-2, 15)
    g.lineTo(0, 5)
    g.moveTo(7, -5)
    g.lineTo(-2, -15)
    g.lineTo(0, -5)
    g.fill()
    g.restore()
  }
  g.globalAlpha = 1
}

function petals (n, len, wide, color, rot = 0) {
  g.fillStyle = color
  for (let i = 0; i < n; i++) {
    g.save()
    g.rotate(i / n * TAU + rot)
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(len * .5, -wide, len, 0)
    g.quadraticCurveTo(len * .5, wide, 0, 0)
    g.fill()
    g.restore()
  }
}

function drawFlower (f, now, t) {
  if (!seen(f, 40)) return
  const age = Math.max(0, Math.min(1, (now - f.t) / 7000))
  const pad = 1 - (1 - Math.min(1, age * 2)) ** 3
  const open = Math.max(0, age * 2 - 1)
  const h = f.x * 13 + f.y * 7
  g.save()
  g.translate(f.x + Math.sin(t * .4 + h) * 2, f.y + Math.cos(t * .33 + h) * 2)
  g.rotate(h)
  g.fillStyle = '#2f6b52'
  g.beginPath()
  g.arc(0, 0, 21 * pad, .25, TAU - .25)
  g.lineTo(0, 0)
  g.fill()
  if (open > 0) {
    const c = FLOWERS[f.k % 5]
    g.translate(-3, 0)
    g.globalAlpha = .75
    petals(8, 15 * open, 5, c)
    g.globalAlpha = 1
    petals(f.k > 4 ? 9 : 6, 10 * open, 4, c, .4)
    g.fillStyle = '#ffcf6e'
    g.beginPath()
    g.arc(0, 0, 2.7 * open, 0, TAU)
    g.fill()
  }
  g.restore()
  if (f.k > 4) glow(f.x, f.y, 52, '#ffc46b', .45 * open)
}

function drawLotus (l, t) {
  if (!seen(l, 200)) return
  glow(l.x, l.y, 90 + 130 * l.open, '#ffb6a0', .15 + .5 * l.open)
  g.save()
  g.translate(l.x, l.y)
  g.rotate(Math.sin(t * .15 + l.x) * .08)
  g.fillStyle = '#28604c'
  for (let i = 0; i < 5; i++) {
    g.beginPath()
    g.arc(Math.cos(i * 1.257) * 50, Math.sin(i * 1.257) * 50, 31, 0, TAU)
    g.fill()
  }
  const o = .35 + .65 * l.open
  petals(12, 74 * o, 17, '#d98a8d')
  petals(10, 58 * o, 15, '#efb3ab', .2)
  petals(8, 40 * o, 12, '#fbdccb', .4)
  g.fillStyle = '#ffd27a'
  g.beginPath()
  g.arc(0, 0, 4 + 8 * l.open, 0, TAU)
  g.fill()
  g.restore()
}

export function drawVessel (c, kind, color) {
  c.lineJoin = 'round'
  if (kind === 0) {
    c.fillStyle = '#f3ead3'
    c.beginPath()
    c.moveTo(31, 0)
    c.quadraticCurveTo(8, -19, -25, -9)
    c.lineTo(-25, 9)
    c.quadraticCurveTo(8, 19, 31, 0)
    c.fill()
    c.fillStyle = '#cdbf9f'
    c.beginPath()
    c.moveTo(21, 0)
    c.quadraticCurveTo(5, -11, -18, -5)
    c.lineTo(-18, 5)
    c.quadraticCurveTo(5, 11, 21, 0)
    c.fill()
    c.strokeStyle = '#fffaf0'
    c.lineWidth = 1.5
    c.beginPath()
    c.moveTo(29, 0)
    c.lineTo(-24, 0)
    c.stroke()
  } else if (kind === 1) {
    c.fillStyle = '#7fae6a'
    c.beginPath()
    c.moveTo(35, 0)
    c.quadraticCurveTo(6, -23, -27, 0)
    c.quadraticCurveTo(6, 23, 35, 0)
    c.fill()
    c.strokeStyle = '#d3e3a8'
    c.lineWidth = 1.6
    c.beginPath()
    c.moveTo(33, 0)
    c.quadraticCurveTo(0, 2, -36, -5)
    for (const x of [-12, 1, 14]) {
      c.moveTo(x, 0)
      c.lineTo(x + 8, -7)
      c.moveTo(x, 0)
      c.lineTo(x + 8, 7)
    }
    c.stroke()
  } else {
    c.fillStyle = '#f2d878'
    c.beginPath()
    c.moveTo(-31, 0)
    c.quadraticCurveTo(-18, -17, 2, -16)
    c.quadraticCurveTo(19, -13, 19, 0)
    c.quadraticCurveTo(19, 13, 2, 16)
    c.quadraticCurveTo(-18, 17, -31, 0)
    c.fill()
    c.fillStyle = '#dcb955'
    for (const s of [-1, 1]) {
      c.beginPath()
      c.ellipse(-6, 10 * s, 13, 5, -.12 * s, 0, TAU)
      c.fill()
    }
    c.fillStyle = '#e88638'
    c.beginPath()
    c.ellipse(29, 0, 7, 4.5, 0, 0, TAU)
    c.fill()
    c.fillStyle = '#f8e391'
    c.beginPath()
    c.arc(18, 0, 10, 0, TAU)
    c.fill()
    c.fillStyle = '#2a2a22'
    for (const s of [-1, 1]) {
      c.beginPath()
      c.arc(22, 6 * s, 1.6, 0, TAU)
      c.fill()
    }
  }
  c.fillStyle = color
  c.beginPath()
  c.arc(-4, 0, 6, 0, TAU)
  c.fill()
  c.fillStyle = 'rgba(255,255,255,.75)'
  c.beginPath()
  c.arc(-4, 0, 2.6, 0, TAU)
  c.fill()
}

function text (s, x, y, size, alpha, color = '#f4ecd2') {
  g.font = `${size}px "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif`
  g.textAlign = 'center'
  g.globalAlpha = alpha
  g.lineWidth = 4
  g.strokeStyle = 'rgba(6,26,35,.6)'
  g.strokeText(s, x, y)
  g.fillStyle = color
  g.fillText(s, x, y)
  g.globalAlpha = 1
}

export function burst (x, y, n) {
  for (let i = 0; i < n && flies.length < 160; i++) flies.push({ x, y, a: Math.random() * TAU, p: Math.random() * TAU, life: 9 + Math.random() * 8 })
}

let jolt = 0
export function shake (n) { if (!calm) jolt = Math.max(jolt, n) }

// `small` is for boats hit in an air strike: no big flash, so many hits cannot strobe.
export function explode (x, y, color, small) {
  const colors = ['#8a3dff', '#c58bff', '#5b1fd6', '#f0dcff', '#ff5ce1', color]
  for (let i = 0; i < (small ? 60 : 170) && bits.length < 600; i++) {
    const a = Math.random() * TAU
    const v = 60 + Math.random() ** 1.6 * 950
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 3 + Math.random() * 11, a, spin: (Math.random() - .5) * 18, age: 0, life: 1.2 + Math.random() * 2, c: colors[i % colors.length] })
  }
  for (let i = 0; i < (small ? 0 : 9); i++) {
    const a = i / 9 * TAU + Math.random()
    const v = 60 + Math.random() * 190
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, flash: 130 + Math.random() * 110, age: 0, life: 1 + Math.random() * .9 })
  }
  bits.push({ x, y, vx: 0, vy: 0, flash: small ? 150 : 620, age: 0, life: small ? 1.6 : .9 })
}

// Three jets crossing over the viewer, with a ring on every boat they are about to hit.
function drawStrike (s, boats, now) {
  const t = now - s.t
  if (t > STRIKE.over + 2200) return
  for (const b of boats) {
    if (!b.hit || t < 250) continue
    const p = Math.min(1, (t - 250) / 1200)
    g.globalAlpha = p * .9
    g.strokeStyle = '#ff5a4c'
    g.lineWidth = 2.5
    const r = 96 - 52 * p
    g.beginPath()
    g.arc(b.x, b.y, r, 0, TAU)
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(b.x + x * (r - 12), b.y + y * (r - 12))
      g.lineTo(b.x + x * (r + 12), b.y + y * (r + 12))
    }
    g.stroke()
  }
  const x = s.x + (t - STRIKE.over) / 1000 * STRIKE.speed
  for (const [dx, dy] of [[0, -60], [-150, -210], [-150, 90]]) {
    g.save()
    g.translate(x + dx, s.y + dy)
    g.globalAlpha = .5
    const trail = g.createLinearGradient(-620, 0, -50, 0)
    trail.addColorStop(0, 'rgba(240,220,255,0)')
    trail.addColorStop(1, 'rgba(240,220,255,.8)')
    g.fillStyle = trail
    g.fillRect(-620, -15, 570, 5)
    g.fillRect(-620, 10, 570, 5)
    g.globalAlpha = 1
    g.scale(1.5, 1.5)
    g.fillStyle = '#c9c4dc'
    g.strokeStyle = '#2a1746'
    g.lineWidth = 1.5
    g.beginPath()
    for (const [px, py] of [[52, 0], [30, 5], [14, 7], [-16, 38], [-26, 38], [-16, 8], [-30, 9], [-42, 20], [-48, 20], [-42, 0], [-48, -20], [-42, -20], [-30, -9], [-16, -8], [-26, -38], [-16, -38], [14, -7], [30, -5]]) g.lineTo(px, py)
    g.closePath()
    g.fill()
    g.stroke()
    g.fillStyle = '#5b1fd6'
    g.beginPath()
    g.ellipse(27, 0, 9, 3, 0, 0, TAU)
    g.fill()
    g.restore()
  }
  g.globalAlpha = 1
}

// The great duck of the deep. It appears once, and does not flicker.
function scare (now, since) {
  const t = (now - since) / 1000
  const at = SCARE_AT / 1000
  if (t > at + 1.5) return
  const out = Math.min(1, Math.max(0, (at + 1.5 - t) / .45))
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.globalAlpha = Math.min(1, Math.max(0, (t - .35) / .7)) * .97 * out
  g.fillStyle = '#07020f'
  g.fillRect(-60, -60, W + 120, H + 120)
  g.globalAlpha = 1
  if (t < at) return

  const p = Math.min(1, (t - at) / .16)
  const lunge = calm ? 1 : .12 + .88 * p * p + (t - at) * .14
  const j = calm ? 0 : 9 * out
  const S = Math.min(W, H * 1.15) * .0052 * lunge
  glow(W / 2, H / 2, Math.max(W, H) * .8, '#8a3dff', .75 * out)
  g.globalAlpha = out
  g.translate(W / 2 + (Math.random() - .5) * j, H / 2 + (Math.random() - .5) * j)
  g.scale(S, S)
  // Head, with ragged feathers.
  g.fillStyle = '#1c0a33'
  g.beginPath()
  for (let i = 0; i <= 44; i++) {
    const a = i / 44 * TAU
    const r = i % 2 ? 84 : 98 + 9 * Math.sin(i * 3.7)
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r - 8)
  }
  g.fill()
  for (const s of [-1, 1]) {
    g.fillStyle = '#f7ecff'
    g.beginPath()
    g.ellipse(41 * s, -30, 27, 30, 0, 0, TAU)
    g.fill()
    g.fillStyle = '#b04dff'
    g.beginPath()
    g.arc(38 * s, -26, 17, 0, TAU)
    g.fill()
    g.fillStyle = '#07020f'
    g.beginPath()
    g.ellipse(37 * s, -26, 4, 15, 0, 0, TAU)
    g.fill()
    // Furious eyebrows.
    g.beginPath()
    g.moveTo(8 * s, -22)
    g.lineTo(74 * s, -52)
    g.lineTo(74 * s, -66)
    g.lineTo(8 * s, -66)
    g.fillStyle = '#1c0a33'
    g.fill()
  }
  // A beak that ducks should not have.
  g.fillStyle = '#ff9a2e'
  g.beginPath()
  g.ellipse(0, 41, 66, 47, 0, 0, TAU)
  g.fill()
  g.fillStyle = '#2a0316'
  g.beginPath()
  g.ellipse(0, 44, 54, 34, 0, 0, TAU)
  g.fill()
  g.fillStyle = '#ff5c8a'
  g.beginPath()
  g.ellipse(0, 63, 25, 13, 0, 0, TAU)
  g.fill()
  g.fillStyle = '#fffaf0'
  for (let i = -4; i <= 4; i++) {
    const x = i * 11
    const edge = 34 * Math.sqrt(1 - (x / 54) ** 2)
    g.beginPath()
    g.moveTo(x - 5.5, 44 - edge)
    g.lineTo(x + 5.5, 44 - edge)
    g.lineTo(x, 44 - edge + 17)
    g.moveTo(x - 5, 44 + edge)
    g.lineTo(x + 5, 44 + edge)
    g.lineTo(x, 44 + edge - 12)
    g.fill()
  }
  g.globalAlpha = 1
}

export function render (w, now, dt) {
  const t = now / 1000 % 1e5
  const { me } = w
  const ease = 1 - Math.exp(-dt * 2.2)
  cam.x += (me.x - cam.x) * ease
  cam.y += (me.y - cam.y) * ease
  const boats = [...w.peers.values(), ...w.dummies.values(), ...(w.entered ? [me] : [])].filter(b => !b.gone)
  const s = sky(now)

  // Shake the whole view, slightly enlarged so its edges stay hidden.
  if (jolt > 0) {
    jolt *= Math.exp(-dt * 2.6)
    if (jolt < .02) jolt = 0
    const r = () => (Math.random() - .5) * jolt
    canvas.style.transform = jolt ? `translate(${r() * 58}px,${r() * 58}px) rotate(${r() * 3.2}deg) scale(${1 + jolt * .09})` : ''
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  reflections(s, t)
  g.setTransform(dpr * Z, 0, 0, dpr * Z, dpr * (W / 2 - cam.x * Z), dpr * (H / 2 - cam.y * Z))

  drawKoi(boats, t, dt)
  for (let i = w.ripples.length - 1; i >= 0; i--) {
    const r = w.ripples[i]
    r.age += dt
    const p = r.age / r.life
    if (p >= 1) { w.ripples.splice(i, 1); continue }
    if (p < 0) continue
    g.globalAlpha = (1 - p) ** 1.5 * r.alpha
    g.strokeStyle = r.color
    g.lineWidth = 1.6
    g.beginPath()
    g.ellipse(r.x, r.y, r.size * Math.sqrt(p), r.size * Math.sqrt(p) * .94, 0, 0, TAU)
    g.stroke()
  }
  g.globalAlpha = 1
  for (const f of w.flowers.values()) drawFlower(f, now, t)
  for (const l of LOTUSES) drawLotus(l, t)
  drawLand(t)

  // Boats near each other are joined by a thread of light.
  for (let i = 0; i < boats.length; i++) {
    for (let j = i + 1; j < boats.length; j++) {
      const a = boats[i]
      const b = boats[j]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (d > NEAR) continue
      g.globalAlpha = (1 - d / NEAR) * .8
      const gr = g.createLinearGradient(a.x, a.y, b.x, b.y)
      gr.addColorStop(0, LIGHTS[a.c][1])
      gr.addColorStop(1, LIGHTS[b.c][1])
      g.strokeStyle = gr
      g.lineWidth = 1.8
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.quadraticCurveTo((a.x + b.x) / 2 + Math.sin(t) * 14, (a.y + b.y) / 2 + Math.cos(t * .8) * 14 + 12, b.x, b.y)
      g.stroke()
    }
  }
  g.globalAlpha = 1

  const br = breath(now)
  for (const b of boats) {
    if (!seen(b, 200)) continue
    const color = LIGHTS[b.c][1]
    const resting = Math.max(0, Math.min(1, (b.rest - 4) / 3))
    glow(b.x, b.y, 105 + resting * br.v * 45, color, .55)
    if (resting) {
      g.globalAlpha = resting * .75
      g.strokeStyle = color
      g.lineWidth = 2
      g.beginPath()
      g.arc(b.x, b.y, 44 + br.v * 44, 0, TAU)
      g.stroke()
      g.globalAlpha = 1
      if (b === me) text(br.word, b.x, b.y + 122, 17, resting * .95)
    }
    g.save()
    g.translate(b.x, b.y + Math.sin(t * 1.3 + b.phase) * 1.5)
    g.rotate(b.a + Math.sin(t * .9 + b.phase) * .04)
    drawVessel(g, b.v, color)
    g.restore()
    if (b !== me) text(b.name, b.x, b.y + 48, 14, .85)
    if (b.word && now < b.wordEnd) text(b.word, b.x, b.y - 42, 20, Math.min(1, (b.wordEnd - now) / 900), color)
  }

  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]
    if ((b.age += dt) > b.life) { bits.splice(i, 1); continue }
    const fade = 1 - b.age / b.life
    if (b.flash) { glow(b.x, b.y, b.flash * (1 - .55 * fade), '#a14dff', fade) }
    const drag = Math.exp(-dt * 2)
    b.vx *= drag
    b.vy *= drag
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.flash) continue
    b.a += b.spin * dt * fade
    g.globalAlpha = Math.min(1, fade * 1.8)
    g.fillStyle = b.c
    g.beginPath()
    g.ellipse(b.x, b.y, b.r, b.r * .5, b.a, 0, TAU)
    g.fill()
    g.globalAlpha = 1
  }

  for (let i = flies.length - 1; i >= 0; i--) {
    const f = flies[i]
    if ((f.life -= dt) < 0) { flies.splice(i, 1); continue }
    f.a += (Math.random() - .5) * dt * 7
    f.x += Math.cos(f.a) * 24 * dt
    f.y += Math.sin(f.a) * 24 * dt
    glow(f.x, f.y, 15, '#e6f08a', Math.min(1, f.life / 2) * (.55 + .45 * Math.sin(t * 2.4 + f.p)))
  }

  for (let i = w.lanterns.length - 1; i >= 0; i--) {
    const l = w.lanterns[i]
    const age = (now - l.t) / 1000
    if (age > 24) { w.lanterns.splice(i, 1); continue }
    const x = l.x + Math.sin(age * .4) * 24
    const y = l.y - age * 21
    const fade = Math.min(1, age, (24 - age) / 6)
    const k = 1 + age * .025
    glow(x, y, 85 * k, '#ffb45e', fade * .75)
    g.globalAlpha = fade
    g.fillStyle = '#ffcf87'
    g.beginPath()
    g.moveTo(x - 10 * k, y + 13 * k)
    g.quadraticCurveTo(x - 20 * k, y - 15 * k, x, y - 19 * k)
    g.quadraticCurveTo(x + 20 * k, y - 15 * k, x + 10 * k, y + 13 * k)
    g.fill()
    g.fillStyle = '#e8803c'
    g.fillRect(x - 10 * k, y + 11 * k, 20 * k, 3 * k)
    text(l.text, x, y + 44 * k, 16, fade)
  }
  if (w.strike) drawStrike(w.strike, boats, now)
  if (w.scare) scare(now, w.scare)
}
