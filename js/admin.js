// A small easter egg. Only the public half of the key is here: it can check that a
// boom really came from the pond's keeper, but it cannot be used to make one.
const PUBLIC = { kty: 'EC', crv: 'P-256', x: 'i7jMI-nl_r2Bj1JOgBkx8jCq9KcWzJdXKZJaif3y8QQ', y: 'AaXVtVBDCtndTfhMOz_kK-PhDCL_hlGQuYjcJiv0eBM' }
const ALGO = { name: 'ECDSA', namedCurve: 'P-256' }
const SIGN = { name: 'ECDSA', hash: 'SHA-256' }
const FRESH = 120e3
const words = (to, t) => new TextEncoder().encode(`stillwater boom|${to}|${t}`)
const used = new Set()
let verifier

// Returns the id of the boat to pop, or null if this is not genuine, or is a repeat.
export async function checkBoom (m) {
  if (!m || typeof m.to !== 'string' || !Number.isFinite(m.t) || typeof m.s !== 'string' || m.s.length > 120) return null
  if (Math.abs(Date.now() - m.t) > FRESH) return null
  const tag = m.to + m.t
  try {
    verifier ??= crypto.subtle.importKey('jwk', PUBLIC, ALGO, false, ['verify'])
    const sig = Uint8Array.from(atob(m.s), c => c.charCodeAt(0))
    if (!await crypto.subtle.verify(SIGN, await verifier, sig, words(m.to, m.t)) || used.has(tag)) return null
  } catch { return null }
  used.add(tag)
  return m.to
}

// Turns the keeper's code into a function that signs booms. Throws if the code is wrong.
export async function unlock (code) {
  const key = await crypto.subtle.importKey('jwk', { ...PUBLIC, d: code.trim() }, ALGO, false, ['sign'])
  const sign = async (to, t = Date.now()) => {
    const sig = new Uint8Array(await crypto.subtle.sign(SIGN, key, words(to, t)))
    return { to, t, s: btoa(String.fromCharCode(...sig)) }
  }
  if (!await checkBoom(await sign('test'))) throw new Error('Wrong code')
  return sign
}
