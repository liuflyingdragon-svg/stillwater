// Everything that can travel between players is an index into one of these lists.
// That is the whole moderation system: there is no way to send your own text.
// Keep version.txt the same as this: it is how open pages notice an update.
export const VERSION = '9'
export const SCARE_AT = 1300 // ms after a boom
export const STRIKE = { over: 1700, speed: 1300 } // ms until the jets are overhead, and how fast they cross
export const APP_ID = 'stillwater-pond/v1'

export const LIGHTS = [
  ['Amber', '#ffc46b'], ['Persimmon', '#ff8a4c'], ['Rose', '#ff9aa0'],
  ['Moon', '#f4ecd2'], ['Jade', '#8fe3b4'], ['Rain', '#8fd0ff']
]
export const VESSELS = ['Paper boat', 'Willow leaf', 'Duck']
export const ADJ = ['Quiet', 'Drowsy', 'Mossy', 'Gentle', 'Drifting', 'Velvet', 'Misty', 'Patient', 'Humming', 'Silver', 'Wandering', 'Mellow']
export const NOUN = ['Heron', 'Otter', 'Willow', 'Moth', 'Pebble', 'Fern', 'Cricket', 'Minnow', 'Lantern', 'Cloud', 'Sparrow', 'Reed']
export const WORDS = ['Hello', 'Come drift with me', 'Shall we sing?', 'Let’s rest here a while', 'This is lovely', 'Thank you', 'I’m glad you’re here', 'Goodnight']
export const WISHES = ['May you sleep well tonight', 'May someone be kind to you today', 'May the hard thing get easier', 'May you be proud of yourself', 'May you hear good news soon', 'May the people you miss be well', 'May you have time to rest']

// D major pentatonic: any two notes sound good together.
export const NOTES = [293.66, 329.63, 369.99, 440, 493.88, 587.33]

// Everyone's clock drives the same sky and the same breath, so neither needs syncing.
export const SKY_MS = 12 * 60e3
export const BREATH = { in: 4, hold: 2, out: 6 }
export function breath (ms) {
  const { in: i, hold: h, out: o } = BREATH
  const t = (ms / 1000) % (i + h + o)
  const ease = x => .5 - Math.cos(x * Math.PI) / 2
  if (t < i) return { v: ease(t / i), word: 'breathe in' }
  if (t < i + h) return { v: 1, word: 'hold' }
  return { v: 1 - ease((t - i - h) / o), word: 'breathe out' }
}

export const shoreR = a => 1700 + 70 * Math.sin(3 * a + 1) + 45 * Math.sin(5 * a + .4) + 25 * Math.sin(11 * a)
export const LOTUSES = [[0, -430], [980, -620], [760, 860], [-690, 940], [-1120, -380]].map(([x, y]) => ({ x, y, open: .08, full: false }))
export const FLOWER_MAX = 240
export const FLOWER_LIFE = 7 * 864e5
export const NEAR = 250
