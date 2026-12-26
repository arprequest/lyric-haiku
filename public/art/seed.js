// The same text always gives the same numbers, so a song always blooms the same way.
const hash = text => {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h
}

export function random(text) {
  let h = hash(text)
  return () => {
    h = h + 0x6D2B79F5 | 0
    let t = Math.imul(h ^ h >>> 15, 1 | h)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

export const TREES = 3
export const CARDS = 4 // ready-made share pictures per tree

export const songSeed = (title, artist) => `${title || ''}|${artist || ''}`
export const treeFor = seed => 1 + Math.floor(random(seed + 'tree')() * TREES)
export const cardFor = seed => `${treeFor(seed)}-${1 + Math.floor(random(seed + 'card')() * CARDS)}`
