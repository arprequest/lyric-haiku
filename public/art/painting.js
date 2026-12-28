// Puts the painted cherry tree behind a page, then lets it bloom.
// Served as it is (not bundled): the app loads it after the words are on screen,
// and the haiku and artist pages share it. Artwork comes from art/prepare.py.
import places from './places.js'
import { random, treeFor } from './seed.js'

const W = 596, H = 336 // units every painting is measured in
const CELL = 260 // one flower in flowers.webp: 4 stages across, 3 poses down
const PAPER = '251,249,243'
const WOOD = 1.05, OPEN = 1.9 // seconds for the tree to appear, and for a flower to open
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const phone = () => innerWidth <= 900

const images = {}
const load = name => images[name] ??= new Promise((done, fail) => {
  const image = new Image()
  image.onload = () => done(image)
  image.onerror = fail
  image.src = `/art/${name}.webp`
})
const loadAll = async names => Object.fromEntries(await Promise.all(names.map(async n => [n, await load(n)])))
const artFor = async tree => {
  const art = await loadAll(['garden', `tree-${tree}`, `grow-${tree}`, 'flowers', 'washes'])
  return { ...art, tree: art[`tree-${tree}`], grow: art[`grow-${tree}`] }
}

function canvas(width, height, scale = 1) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, width * scale)
  c.height = Math.max(1, height * scale)
  const context = c.getContext('2d')
  context.scale(scale, scale)
  context.imageSmoothingQuality = 'high'
  return context
}

function fit(element, maxScale = 2) {
  const { width, height } = element.getBoundingClientRect()
  const scale = Math.min(maxScale, devicePixelRatio || 1)
  element.width = width * scale
  element.height = height * scale
  const c = element.getContext('2d')
  c.setTransform(scale, 0, 0, scale, 0, 0)
  c.imageSmoothingQuality = 'high'
  return { c, w: width, h: height, scale }
}

// ---- where everything grows

// Each line of the poem gets one limb, with one large blossom per syllable.
function bloom(tree, seed, counts, { open = [.95, 1.6, 2.3], lush = 1 } = {}) {
  const r = random(seed + 'bloom'), flowers = [], washes = []
  places.trees[tree].limbs.forEach((twigs, limb) => {
    const pick = () => twigs[Math.floor(r() * twigs.length)]
    const crown = limb === 3
    const at = open[Math.min(limb, 2)] - (crown ? .9 : 0)
    const large = []
    for (let i = 0; i < (crown ? 0 : counts[limb]); i++) {
      let best, room = -1
      for (let j = 0; j < 26; j++) {
        const p = pick()
        const free = Math.min(400, ...large.map(q => Math.hypot(q[0] - p[0], (q[1] - p[1]) * 1.4))) * (.75 + r() * .25)
        if (free > room) { room = free; best = p }
      }
      large.push(best)
    }
    large.sort((a, b) => b[0] - a[0]).forEach(([x, y], i) => flowers.push({
      x, y, size: 31 + r() * 5, pose: Math.floor(r() * 3), turn: (r() - .5) * 1.1, stage: 3, at: at + i * .13, large: true,
    }))
    const small = [], wanted = Math.round((crown ? 58 : 42) * lush * Math.min(1, twigs.length / 105))
    for (let tries = 0; small.length < wanted && tries < 400; tries++) {
      const p = pick(), near = (list, gap) => list.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)
      if (near(large, 16) || near(small, 7)) continue
      small.push(p)
      const q = r()
      flowers.push({
        x: p[0], y: p[1], size: q < .6 ? 17 + r() * 7 : 14 + r() * 4, pose: Math.floor(r() * 3), turn: (r() - .5) * 1.7,
        stage: q < .6 ? 3 : q < .76 ? 2 : q < .9 ? 1 : 0, at: at + .1 + r() * 1.1,
      })
    }
    const soft = crown ? 13 : 10
    for (let i = 0; i < soft; i++) {
      const [x, y] = twigs[Math.floor((i + r()) / soft * twigs.length)]
      washes.push({
        x: x + (r() - .5) * 12, y: y - 2 + (r() - .5) * 10, size: 58 + r() * 34, pose: Math.floor(r() * 6),
        turn: r() * Math.PI * 2, strength: .75 + r() * .25, at: Math.max(.5, at - .5 + r() * .45),
      })
    }
  })
  flowers.sort((a, b) => !!a.large - !!b.large || a.y - b.y)
  return { flowers, washes }
}

// Stand the tree on the mossy bank. The garden fills the width, or on a phone sits at the top.
function arrange(tree, w, h, small, foot) {
  const s = small ? Math.min(1.35, w / 440, (foot - 84) / 326) : Math.max(w / W, h * .62 / H)
  const garden = { s, x: w - W * s, y: small ? foot - 316 * s : Math.min(h - 312 * s, h - H * s) }
  const spot = small ? [500, 281] : [532, 277]
  const headroom = (garden.y + spot[1] * s - 20) / (300 * s) // keep the crown on the page
  return { garden, tree: plant(tree, garden, small ? .98 : Math.min(.72, headroom), spot) }
}
function plant(tree, garden, size, [x, y]) {
  const s = garden.s * size * places.trees[tree].size, [fx, fy] = places.trees[tree].foot
  return { s, x: garden.x + x * garden.s - fx * s, y: garden.y + y * garden.s - fy * s }
}

// ---- painting

const drawPage = (c, image, at) => c.drawImage(image, at.x, at.y, W * at.s, H * at.s)

function drawWash(c, art, b, k, at) {
  const s = b.size * at.s * (.72 + .28 * k)
  c.save()
  c.globalAlpha = b.strength * k
  c.translate(at.x + b.x * at.s, at.y + b.y * at.s)
  c.rotate(b.turn)
  c.drawImage(art.washes, b.pose % 3 * 300, Math.floor(b.pose / 3) * 280, 300, 280, -s / 2, -s * .467, s, s * .933)
  c.restore()
}

// k runs 0 to 1: the flower swells through its painted stages, each melting into the next.
function drawFlower(c, art, b, k, at) {
  if (k <= 0) return
  const p = Math.min(b.stage, k * (b.stage + .001) * 1.02), stage = Math.min(b.stage, Math.floor(p))
  const part = p - stage, mix = part * part * (3 - 2 * part)
  const grown = b.stage ? .5 + .5 * (p / b.stage) ** .8 : .55 + .45 * k
  const s = b.size * 1.18 * grown * at.s * (b.stage < 3 ? .8 : 1), born = Math.min(1, k * 9)
  const cell = (n, alpha) => {
    c.globalAlpha = alpha
    c.drawImage(art.flowers, n * CELL, b.pose * CELL, CELL, CELL, -.5, -.5, 1, 1)
  }
  c.save()
  c.translate(at.x + b.x * at.s, at.y + b.y * at.s)
  c.rotate(b.turn + (1 - k) * .25)
  c.scale(s, s)
  if (stage < b.stage && mix > 0) {
    cell(stage, born * (mix < .55 ? 1 : 1 - (mix - .55) / .45))
    cell(stage + 1, born * Math.min(1, mix / .6))
  } else cell(stage, born)
  c.restore()
}

// Uncovers the tree from the roots outward, the way a branch would grow.
function brush(art) {
  const pixels = image => {
    const c = canvas(W, H)
    c.drawImage(image, 0, 0, W, H)
    return c.getImageData(0, 0, W, H)
  }
  const tree = pixels(art.tree), order = pixels(art.grow).data, full = tree.data.slice()
  const c = canvas(W, H)
  return k => {
    const edge = k * 285
    for (let i = 3; i < full.length; i += 4) {
      if (full[i]) tree.data[i] = full[i] * Math.max(0, Math.min(1, (edge - order[i - 1]) / 26))
    }
    c.putImageData(tree, 0, 0)
    return c.canvas
  }
}

let petal
function petalOf(art) {
  if (petal) return petal
  const c = canvas(66, 64)
  c.beginPath()
  c.moveTo(33, 64)
  c.bezierCurveTo(8, 50, -6, 22, 10, 4)
  c.lineTo(33, 0)
  c.lineTo(56, 4)
  c.bezierCurveTo(72, 22, 58, 50, 33, 64)
  c.clip()
  c.drawImage(art.flowers, 3 * CELL + 97, 38, 66, 64, 0, 0, 66, 64)
  return petal = c.canvas
}

// Fade the painting behind small text, so it stays easy to read.
function veil(c, boxes) {
  for (const [left, top, right, bottom] of boxes) {
    c.save()
    c.translate((left + right) / 2, (top + bottom) / 2)
    c.scale((right - left) / 2 + 110, (bottom - top) / 2 + 60)
    const fade = c.createRadialGradient(0, 0, .35, 0, 0, 1)
    fade.addColorStop(0, `rgba(${PAPER},.66)`)
    fade.addColorStop(1, `rgba(${PAPER},0)`)
    c.fillStyle = fade
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
}

// ---- a tree behind a section

/**
 * Paints behind `stage`. Options: seed (picks the tree and its flowers), counts (syllables
 * per line), tree, foot (bottom of the painting on phones), pace (bloom options).
 * Elements marked data-veil get a lighter background. Returns { replay, stop }.
 */
export function paintTree(stage, { seed, counts = [5, 7, 5], tree = treeFor(seed), foot = 430, pace } = {}) {
  const [base, live] = [0, 1].map(() => {
    const c = document.createElement('canvas')
    c.setAttribute('aria-hidden', 'true')
    return c
  })
  stage.prepend(base, live)
  const plan = bloom(tree, seed, counts.map(n => Math.max(1, Math.min(14, n))), pace)
  const end = Math.max(...plan.flowers.map(b => b.at)) + OPEN
  let frame, art, stopped = false, visible = true

  // With reduced motion the tree is simply there, unless the visitor asks to see it bloom.
  function run(finished, asked) {
    cancelAnimationFrame(frame)
    const small = phone()
    const { c: ink, w, h, scale } = fit(base), { c: air } = fit(live)
    // Search results can make the section taller; the tree stays where it was.
    const at = arrange(tree, w, Math.min(h, Math.max(720, Math.min(860, innerHeight))), small, foot)
    drawPage(ink, art.garden, at.garden)
    if (at.garden.x > 0) { // narrower than the page, so soften its left edge
      const fade = ink.createLinearGradient(at.garden.x, 0, at.garden.x + 140, 0)
      fade.addColorStop(0, `rgb(${PAPER})`)
      fade.addColorStop(1, `rgba(${PAPER},0)`)
      ink.fillStyle = fade
      ink.fillRect(at.garden.x - 1, 0, 141, h)
    }
    if (!small) {
      const top = stage.getBoundingClientRect()
      veil(ink, [...stage.querySelectorAll('[data-veil]')].map(e => {
        const b = e.getBoundingClientRect()
        return [b.left - top.left, b.top - top.top, b.right - top.left, b.bottom - top.top]
      }))
    }
    const r = random(seed + 'air')
    const petals = Array.from({ length: 8 }, () => ({
      from: plan.flowers[Math.floor(r() * plan.flowers.length)], wait: r() * 9, size: 7 + r() * 4, fall: 24 + r() * 18, sway: r() * 9,
    }))
    const floor = small ? at.tree.y + H * at.tree.s : h - 10

    const quiet = still && !asked
    if (finished || quiet) {
      plan.washes.forEach(b => drawWash(ink, art, b, 1, at.tree))
      drawPage(ink, art.tree, at.tree)
      plan.flowers.forEach(b => drawFlower(ink, art, b, 1, at.tree))
    }
    if (quiet) return
    let settled = finished, planted = finished
    let uncover = finished ? null : brush(art)
    const open = canvas(w, h, finished ? .01 : scale)
    const wet = new Set(plan.washes), closed = new Set(plan.flowers)
    const start = performance.now()

    const step = now => {
      frame = requestAnimationFrame(step)
      if (!visible && settled) return
      const t = (now - start) / 1000
      air.clearRect(0, 0, w, h)
      if (settled) {
        const since = finished ? t : t - end
        for (const p of petals) {
          if (since < p.wait * .4) continue
          const age = (since + 9 - p.wait) % 14
          const x = at.tree.x + p.from.x * at.tree.s - age * 13 + Math.sin(age * 1.3 + p.sway) * 24
          const y = at.tree.y + p.from.y * at.tree.s + age * p.fall
          if (y > floor) continue
          air.save()
          air.globalAlpha = Math.min(1, age * 2)
          air.translate(x, y)
          air.rotate(age * .9 + p.sway)
          air.scale(p.size * (.35 + .65 * Math.abs(Math.sin(age * 1.9 + p.sway))), p.size)
          air.drawImage(petalOf(art), -.8, -.8, 1.6, 1.6)
          air.restore()
        }
        return
      }
      for (const b of wet) {
        const k = Math.min(1, (t - b.at) / 1.1)
        if (k >= 1) { drawWash(ink, art, b, 1, at.tree); wet.delete(b) }
        else if (k > 0) drawWash(air, art, b, 1 - (1 - k) ** 2.2, at.tree)
      }
      const g = Math.min(1, t / WOOD)
      if (!planted && g >= 1 && !wet.size) { // nothing left to go behind the wood
        planted = true
        drawPage(ink, art.tree, at.tree)
        ink.drawImage(open.canvas, 0, 0, w, h)
      }
      if (!planted) {
        drawPage(air, g < 1 ? uncover(g * (2 - g) * .92 + g * .08) : art.tree, at.tree)
        if (g >= 1) uncover = null
        air.drawImage(open.canvas, 0, 0, w, h)
      }
      for (const b of closed) {
        const k = (t - b.at) / OPEN
        if (k >= 1 && (!b.large || t >= end)) { // large blossoms stay on top until the end
          drawFlower(planted ? ink : open, art, b, 1, at.tree)
          closed.delete(b)
        }
        if (k > 0) drawFlower(air, art, b, Math.min(1, k), at.tree)
      }
      if (t >= end && planted && !closed.size) {
        settled = true
        if (still) { // no endless petals
          cancelAnimationFrame(frame)
          air.clearRect(0, 0, w, h)
        }
      }
    }
    frame = requestAnimationFrame(step)
  }

  const watcher = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  watcher.observe(stage)
  let width = innerWidth, height = 0, timer
  const resized = new ResizeObserver(() => {
    const now = stage.offsetHeight
    if (!art || (innerWidth === width && now === height)) return
    width = innerWidth
    height = now
    clearTimeout(timer)
    timer = setTimeout(() => !stopped && run(true), 200)
  })
  artFor(tree).then(loaded => {
    if (stopped) return
    art = loaded
    height = stage.offsetHeight
    run(false)
    stage.classList.add('painted')
    resized.observe(stage)
  }, () => {}) // no artwork: the words are still there

  return {
    replay: () => art && run(false, true),
    stop() {
      stopped = true
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      watcher.disconnect()
      resized.disconnect()
      base.remove()
      live.remove()
      stage.classList.remove('painted')
    },
  }
}

// ---- the bough that poems hang from

/** Paints a flowering branch across the top of `rail`, and hangs every [data-hang] inside from it. */
export function paintBranch(rail, seed = 'branch') {
  const element = document.createElement('canvas')
  element.setAttribute('aria-hidden', 'true')
  rail.prepend(element)
  let art, stopped = false, drawn = 0
  function draw() {
    const w = rail.offsetWidth, tall = phone() ? 1.35 : 1.7
    if (!w || w === drawn) return
    drawn = w
    const { size: [bw, bh], line, twigs } = places.branch, across = w / bw
    element.style.height = `${bh * tall}px`
    for (const strip of rail.querySelectorAll('[data-hang]')) {
      const x = strip.offsetLeft + strip.offsetWidth / 2
      strip.style.setProperty('--from', `${line[Math.min(line.length - 1, Math.floor(x / across / 12))] * tall}px`)
    }
    const { c } = fit(element, Math.min(2, 4000 / w))
    const r = random(seed), at = { x: 0, y: 0, s: 1 }, spots = []
    for (let i = 0, tries = 0; i < w / 26 && tries < 900; tries++) {
      const p = twigs[Math.floor(r() * twigs.length)], x = p[0] * across, y = p[1] * tall
      if (y < 14 || spots.some(q => Math.hypot(q.x - x, q.y - y) < 17)) continue
      const q = r()
      spots.push({ x, y, size: q < .3 ? 40 + r() * 8 : 24 + r() * 8, pose: Math.floor(r() * 3), turn: (r() - .5) * 1.4, stage: q < .7 ? 3 : Math.floor(r() * 3) })
      i++
    }
    spots.filter(b => b.stage === 3 && b.size > 28).forEach(b => drawWash(c, art, {
      ...b, size: 84 + r() * 30, pose: Math.floor(r() * 6), turn: r() * 6, strength: .9,
    }, 1, at))
    c.drawImage(art.branch, 0, 0, w, bh * tall)
    spots.forEach(b => drawFlower(c, art, b, 1, at))
  }
  const resized = new ResizeObserver(() => art && draw())
  loadAll(['branch', 'flowers', 'washes']).then(loaded => {
    if (stopped) return
    art = loaded
    draw()
    rail.classList.add('painted')
    resized.observe(rail)
  }, () => {})
  return {
    stop() {
      stopped = true
      resized.disconnect()
      element.remove()
      rail.classList.remove('painted')
    },
  }
}

// ---- share pictures: art/cards.mjs renders these once, functions/og adds the words

export async function paintCard(c, tree, seed) {
  const art = await artFor(tree), w = 1200, h = 630
  const garden = { s: w / W, x: 0, y: h - H * w / W }, at = plant(tree, garden, .66, [534, 277])
  c.fillStyle = `rgb(${PAPER})`
  c.fillRect(0, 0, w, h)
  drawPage(c, art.garden, garden)
  veil(c, [[72, 300, 420, 345]])
  const plan = bloom(tree, seed, [5, 7, 5])
  plan.washes.forEach(b => drawWash(c, art, b, 1, at))
  drawPage(c, art.tree, at)
  plan.flowers.forEach(b => drawFlower(c, art, b, 1, at))
}
