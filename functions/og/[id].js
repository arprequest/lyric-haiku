// GET /og/[id] — Dynamic OG image for haiku permalink pages
// Returns a 1200×630 JPEG card suitable for Twitter/X, Facebook, iMessage, etc.
//
// CF Pages Functions block dynamic WASM compilation (compileStreaming/instantiateStreaming
// are unavailable; compile/instantiate from buffer are blocked). Static WASM imports
// (resolved at deploy time by wrangler) produce pre-compiled WebAssembly.Module objects
// that can be instantiated with WebAssembly.instantiate(module, imports).

import satori, { init as initSatori } from 'satori/standalone'
import { Resvg, initWasm } from '@resvg/resvg-wasm'
import jpeg from 'jpeg-js'
import layoutModule from '../../node_modules/satori/layout.wasm'
import resvgModule from '../../node_modules/@resvg/resvg-wasm/index_bg.wasm'
import { cardFor, songSeed } from '../../public/art/seed.js'

const FONTS = [
  { name: 'Yuji Syuku', file: '/fonts/yuji-syuku.ttf', weight: 400, style: 'normal' },
  { name: 'Zen Kaku Gothic New', file: '/fonts/zen-kaku-500.ttf', weight: 500, style: 'normal' },
]

// Module-level caches, reused within the same isolate lifetime
let wasmReady = null
const files = new Map()

// initWasm() throws if called twice, so requests that arrive together on a
// cold isolate must share one initialization.
function initEngines() {
  wasmReady ??= Promise.all([initSatori(layoutModule), initWasm(resvgModule)])
  return wasmReady
}

// Fonts and paintings are the site's own static files. Cache the finished data,
// not the promise: Workers don't allow one request to wait on another's fetch.
async function loadFile(context, path) {
  if (!files.has(path)) {
    const response = await context.env.ASSETS.fetch(new URL(path, context.request.url))
    if (!response.ok) throw new Error(`${path} request failed: ${response.status}`)
    files.set(path, await response.arrayBuffer())
  }
  return files.get(path)
}

export async function onRequestGet(context) {
  const { env, params } = context
  const id = params.id

  if (!id) return new Response('Not found', { status: 404 })

  try {
    const row = await env.DB.prepare(`
      SELECT line1, line2, line3, song_title, song_artist FROM haikus WHERE id = ?
    `).bind(id).first()

    if (!row) return new Response('Not found', { status: 404 })

    const haiku = [row.line1, row.line2, row.line3]
    const songLine = row.song_title
      ? `${row.song_title}, ${row.song_artist}`
      : null
    const painting = `/art/cards/${cardFor(songSeed(row.song_title, row.song_artist))}.jpg`

    const [background, logo, fontData] = await Promise.all([
      loadFile(context, painting),
      loadFile(context, '/logo.svg'),
      Promise.all(FONTS.map(font => loadFile(context, font.file))),
      initEngines(),
    ])

    const svg = await satori(card(haiku, songLine, dataUri('image/jpeg', background), dataUri('image/svg+xml', logo)), {
      width: 1200,
      height: 630,
      fonts: FONTS.map(({ name, weight, style }, i) => ({ name, weight, style, data: fontData[i] })),
    })

    const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } })
    // A painting as PNG is about 850 KB, too heavy for some chat apps' previews
    const { data } = jpeg.encode({ data: resvg.render().pixels, width: 1200, height: 630 }, 84)

    const response = new Response(data, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })

    context.waitUntil(
      env.DB.prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)')
        .bind('og_request', JSON.stringify({ id, song_title: row.song_title, song_artist: row.song_artist }), Date.now())
        .run()
        .catch(() => {})
    )

    return response
  } catch (err) {
    console.error('OG image error:', err)
    return new Response('Error generating image', { status: 500 })
  }
}

// ── Card layout ──────────────────────────────────────────────────────────────

function dataUri(type, buffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${type};base64,${btoa(text)}`
}

const box = (style, children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } })
const image = (src, width, height, style) => ({ type: 'img', props: { src, width, height, style } })

function card(haiku, songLine, background, logo) {
  // The poem has the left of the picture to itself, down to the hills
  const longest = Math.max(...haiku.map(line => line.length))
  const fontSize = longest > 60 ? 28 : longest > 44 ? 32 : longest > 34 ? 36 : longest > 24 ? 42 : 52
  const lines = haiku.map(line => box({ marginBottom: `${Math.round(fontSize * (longest > 34 ? .3 : .5))}px`, textWrap: 'balance' }, line))

  return box({ width: '1200px', height: '630px', position: 'relative', color: '#37413f' }, [
    image(background, 1200, 630, { position: 'absolute', top: 0, left: 0 }),
    box({ position: 'absolute', left: '72px', top: '60px', width: '510px', flexDirection: 'column' }, [
      box({ flexDirection: 'column', fontFamily: 'Yuji Syuku', fontSize: `${fontSize}px`, lineHeight: 1.16, letterSpacing: '-0.05em' }, lines),
      ...(songLine
        ? [box({ marginTop: '8px', fontFamily: 'Zen Kaku Gothic New', fontSize: '23px', lineHeight: 1.3, color: '#56625e' }, songLine)]
        : []),
    ]),
    box({ position: 'absolute', left: '72px', top: '510px', alignItems: 'center', fontFamily: 'Yuji Syuku', fontSize: '31px', letterSpacing: '-0.04em' }, [
      image(logo, 62, 72, { marginRight: '16px' }),
      'Lyric Haiku',
    ]),
  ])
}
