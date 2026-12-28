// Every sound is synthesised here, so there are no audio files to load.
import { NOTES } from './config.js'

let ctx, master, wet, loud
export let on = true

export function start () {
  if (ctx) return
  ctx = new (window.AudioContext || window.webkitAudioContext)()
  master = ctx.createGain()
  master.gain.value = 0
  const limiter = ctx.createDynamicsCompressor()
  master.connect(limiter).connect(ctx.destination)

  loud = ctx.createGain()
  loud.gain.value = 0
  // However many explosions overlap, the total can never go past this ceiling.
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = new Float32Array([-.92, 0, .92])
  loud.connect(ceiling).connect(ctx.destination)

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
  loud.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, .05)
}

// A blown-out, low-quality, far too loud explosion, as the internet intended.
// It skips the limiter to hit harder. The .6 below keeps it kind to people in headphones.
let recent = []
export function boom (vol = 1) {
  if (!ctx || !on) return
  const t = ctx.currentTime
  // Explosions that overlap are each much quieter than the last, so they don't pile up.
  recent = recent.filter(x => t - x < 2.6)
  vol /= (1 + recent.length) ** 2
  if (vol < .02) return
  recent.push(t)
  const len = 2.6
  const rate = ctx.sampleRate
  const buf = ctx.createBuffer(1, rate * len, rate)
  const d = buf.getChannelData(0)
  // Holding each sample for a while gives the crunch of a terrible recording.
  let held = 0
  for (let i = 0; i < d.length; i++) {
    const s = i / rate
    if (i % 7 === 0) held = Math.random() * 2 - 1
    d[i] = held * Math.min(1, s / .004) * (Math.exp(-s * 1.7) + .9 * Math.exp(-(((s - .28) / .1) ** 2)))
  }
  const noise = ctx.createBufferSource()
  noise.buffer = buf
  const dull = ctx.createBiquadFilter()
  dull.frequency.setValueAtTime(7000, t)
  dull.frequency.exponentialRampToValueAtTime(900, t + .5)
  dull.frequency.exponentialRampToValueAtTime(140, t + len)
  const sub = ctx.createOscillator()
  const subGain = ctx.createGain()
  sub.frequency.setValueAtTime(150, t)
  sub.frequency.exponentialRampToValueAtTime(38, t + .45)
  subGain.gain.setValueAtTime(1.5, t)
  subGain.gain.exponentialRampToValueAtTime(.001, t + 2)

  const drive = ctx.createGain()
  drive.gain.value = 5
  const clip = ctx.createWaveShaper()
  clip.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3))
  const out = ctx.createGain()
  out.gain.setValueAtTime(.6 * vol, t)
  out.gain.setValueAtTime(.6 * vol, t + .9)
  out.gain.linearRampToValueAtTime(0, t + len)
  noise.connect(dull).connect(drive)
  sub.connect(subGain).connect(drive)
  drive.connect(clip).connect(out).connect(loud)
  noise.start(t)
  sub.start(t)
  sub.stop(t + 2)
}

function rumble (t, len, hz, vol) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2
  const n = ctx.createBufferSource()
  const f = ctx.createBiquadFilter()
  const a = ctx.createGain()
  n.buffer = buf
  f.frequency.value = hz
  a.gain.value = vol
  n.connect(f).connect(a)
  a.connect(master)
  a.connect(wet)
  n.start(t)
}

// Jets passing overhead: a rising roar that peaks after `peak` seconds, then falls away.
export function jets (peak) {
  if (!ctx || !on) return
  const t = ctx.currentTime
  const len = peak + 1.6
  const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const n = ctx.createBufferSource()
  const f = ctx.createBiquadFilter()
  const a = ctx.createGain()
  n.buffer = buf
  f.type = 'bandpass'
  f.Q.value = .8
  f.frequency.setValueAtTime(500, t)
  f.frequency.exponentialRampToValueAtTime(1900, t + peak)
  f.frequency.exponentialRampToValueAtTime(220, t + len)
  a.gain.setValueAtTime(.001, t)
  a.gain.exponentialRampToValueAtTime(.7, t + peak)
  a.gain.exponentialRampToValueAtTime(.001, t + len)
  n.connect(f).connect(a)
  a.connect(master)
  n.start(t)
}

// The duck. Startling, but it goes through the limiter so it cannot blast anyone's ears.
export function screech () {
  if (!ctx || !on) return
  const t = ctx.currentTime
  for (const hz of [740, 785, 1110, 370]) {
    const o = ctx.createOscillator()
    const a = ctx.createGain()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(hz, t)
    o.frequency.linearRampToValueAtTime(hz * 1.35, t + .12)
    o.frequency.exponentialRampToValueAtTime(hz * .28, t + 1)
    a.gain.setValueAtTime(.17, t)
    a.gain.exponentialRampToValueAtTime(.0001, t + 1.05)
    o.connect(a)
    a.connect(master)
    a.connect(wet)
    o.start(t)
    o.stop(t + 1.05)
  }
  rumble(t, .8, 3500, .4)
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
