// Renders the share-picture backgrounds with the same painting code as the site.
//   node art/cards.mjs     (needs Playwright's Chromium)
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname } from 'node:path'
import { CARDS, TREES } from '../public/art/seed.js'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = new URL('../public', import.meta.url)
const types = { '.js': 'text/javascript', '.webp': 'image/webp', '.svg': 'image/svg+xml' }
const server = createServer(async (request, response) => {
  if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html' }).end('<canvas width=1200 height=630></canvas>')
  try {
    const body = await readFile(new URL(root + request.url))
    response.writeHead(200, { 'Content-Type': types[extname(request.url)] || 'application/octet-stream' }).end(body)
  } catch { response.writeHead(404).end() }
}).listen(0)

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`http://localhost:${server.address().port}/`)
const paint = (tree, seed) => page.evaluate(async ([tree, seed]) => {
  const { paintCard } = await import('/art/painting.js')
  const canvas = document.querySelector('canvas')
  await paintCard(canvas.getContext('2d'), tree, seed)
  return canvas.toDataURL('image/jpeg', .84).split(',')[1]
}, [tree, seed])

await mkdir(new URL(root + '/art/cards/'), { recursive: true })
for (let tree = 1; tree <= TREES; tree++) {
  for (let n = 1; n <= CARDS; n++) {
    await writeFile(new URL(`${root}/art/cards/${tree}-${n}.jpg`), Buffer.from(await paint(tree, `card ${n}`), 'base64'))
  }
}

// The home page's own share picture carries the headline
await page.evaluate(async () => {
  const { paintCard } = await import('/art/painting.js')
  document.fonts.add(await new FontFace('Yuji', 'url(/fonts/yuji-syuku.woff2)').load())
  const c = document.querySelector('canvas').getContext('2d')
  await paintCard(c, 1, 'home-3')
  c.fillStyle = '#37413f'
  c.letterSpacing = '-3px'
  c.font = '66px Yuji'
  ;['There’s a', 'haiku hiding', 'in every song'].forEach((line, i) => c.fillText(line, 72, 120 + i * 74))
  const logo = new Image()
  logo.src = '/logo.svg'
  await logo.decode()
  c.drawImage(logo, 72, 510, 62, 72)
  c.letterSpacing = '-1px'
  c.font = '31px Yuji'
  c.fillText('Lyric Haiku', 150, 557)
})
const home = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', .84).split(',')[1])
await writeFile(new URL(`${root}/art/home-card.jpg`), Buffer.from(home, 'base64'))
await browser.close()
server.close()
