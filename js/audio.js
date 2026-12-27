// Every sound is synthesised here, so there are no audio files to load.
import { NOTES } from './config.js'

let ctx, master, wet
export let on = true

export function start () {
  if (ctx) return
  ctx = new (window.AudioContext || window.webkitAudioContext)()
  master = ctx.createGain()
  master.gain.value = 0
  const limiter = ctx.createDynamicsCompressor()
  master.connect(limiter).connect(ctx.destination)

  const rate = ctx.sampleRate
  const ir = ctx.createBuffer(2, rate * 4, rate)
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3
  }
  const reverb = ctx.createConvolver()
  reverb.buffer = ir
  wet = ctx.createGain()
  wet.gain.value = .5
  wet.connect(reverb).connect(master)

  // Water: brown noise through a slowly opening and closing filter.
  const buf = ctx.createBuffer(1, rate * 12, rate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) d[i] = (last = (last + .02 * (Math.random() * 2 - 1)) / 1.02) * 3
  // Crossfade the end into the start so the loop has no click.
  const f = rate
  for (let i = 0; i < f; i++) d[d.length - f + i] = d[d.length - f + i] * (1 - i / f) + d[i] * (i / f)
  const water = ctx.createBufferSource()
  water.buffer = buf
  water.loop = true
  water.loopStart = 1
  const lp = ctx.createBiquadFilter()
  lp.frequency.value = 420
  lfo(.09, 190, lp.frequency)
  const wg = ctx.createGain()
  wg.gain.value = .3
  water.connect(lp).connect(wg).connect(master)
  water.start()

  // A low, slowly swelling drone.
  for (const [hz, g, r] of [[73.42, .05, .031], [110, .032, .047], [146.83, .022, .023], [220.4, .01, .061]]) {
    const o = ctx.createOscillator()
    const a = ctx.createGain()
    o.frequency.value = hz
    a.gain.value = g
    lfo(r, g * .8, a.gain)
    o.connect(a).connect(wet)
    a.connect(master)
    o.start()
  }
  setInterval(() => { if (!document.hidden && Math.random() < .3) sing(Math.floor(Math.random() * 6), .12, 2) }, 5000)
  setOn(on)
}

function lfo (hz, depth, param) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.frequency.value = hz
  g.gain.value = depth
  o.connect(g).connect(param)
  o.start()
}

export function setOn (v) {
  on = v
  if (!ctx) return
  if (v) ctx.resume()
  master.gain.setTargetAtTime(v ? .8 : 0, ctx.currentTime, .6)
}

export function boom (vol = 1) {
  if (!ctx || !on || vol < .02) return
  const t = ctx.currentTime
  const o = ctx.createOscillator()
  const a = ctx.createGain()
  o.frequency.setValueAtTime(150, t)
  o.frequency.exponentialRampToValueAtTime(34, t + .5)
  a.gain.setValueAtTime(.8 * vol, t)
  a.gain.exponentialRampToValueAtTime(.0001, t + 1.1)
  o.connect(a)
  a.connect(master)
  a.connect(wet)
  o.start(t)
  o.stop(t + 1.1)
  // A silly little tumble of bells as the pieces land.
  ;[5, 3, 4, 1, 2, 0].forEach((n, i) => setTimeout(() => sing(n, vol * .35, 2), 260 + i * 110))
}

export function sing (i, vol = 1, octave = 1) {
  if (!ctx || !on || vol < .02) return
  const t = ctx.currentTime
  for (const [ratio, g, len] of [[1, .2, 3.2], [2, .05, 1.8], [2.76, .03, .9]]) {
    const o = ctx.createOscillator()
    const a = ctx.createGain()
    o.frequency.value = NOTES[i] * octave * ratio
    a.gain.setValueAtTime(0, t)
    a.gain.linearRampToValueAtTime(g * vol, t + .012)
    a.gain.exponentialRampToValueAtTime(.0001, t + len)
    o.connect(a)
    a.connect(master)
    a.connect(wet)
    o.start(t)
    o.stop(t + len)
  }
}
