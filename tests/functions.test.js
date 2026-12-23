import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionToken, isAuthenticated, SESSION_SECONDS } from '../lib/adminAuth.js'
import { matchArtists, slugifyArtist } from '../lib/artistSlug.js'
import { sqliteD1 } from './sqliteD1.js'
import { onRequestGet as stats } from '../functions/api/admin/stats.js'
import { onRequestGet as analytics } from '../functions/api/admin/analytics.js'
import { onRequestGet as session, onRequestPost as login } from '../functions/api/admin/login.js'
import { onRequestPost as saveHaiku } from '../functions/api/haikus.js'
import { onRequest as lyrics } from '../functions/api/lyrics.js'
import { onRequestGet as haikuPage } from '../functions/haiku/[id].js'
import { onRequestGet as artistPage } from '../functions/artist/[slug].js'

const env = { ADMIN_PASSWORD: 'correct horse', DB: sqliteD1() }
const withCookie = cookie => new Request('https://x/', { headers: { Cookie: cookie } })
const post = body => new Request('https://x/', { method: 'POST', body: JSON.stringify(body) })

function fakeDB(rows) {
  const statement = {
    bind: () => statement,
    first: async () => rows[0],
    all: async () => ({ results: rows }),
    run: async () => ({}),
  }
  return { prepare: () => statement }
}

test('admin endpoints reject forged cookies', async () => {
  const signedWithOther = await createSessionToken({ ADMIN_PASSWORD: 'other' })
  for (const value of ['', 'anything', `9999999999999.${'0'.repeat(64)}`, signedWithOther]) {
    const request = withCookie(`admin_session=${value}`)
    assert.equal((await stats({ env, request })).status, 401)
    assert.equal((await analytics({ env, request })).status, 401)
    assert.deepEqual(await (await session({ env, request })).json(), { authenticated: false })
  }
})

test('login issues a session that works until it expires', async () => {
  assert.equal((await login({ env, waitUntil() {}, request: post({ password: 'wrong' }) })).status, 401)
  const response = await login({ env, waitUntil() {}, request: post({ password: env.ADMIN_PASSWORD }) })
  const cookie = response.headers.get('Set-Cookie').split(';')[0]
  const request = withCookie(`other=1; ${cookie}`)
  assert.equal(await isAuthenticated(request, env), true)
  assert.equal(await isAuthenticated(request, env, Date.now() + SESSION_SECONDS * 1000 + 1000), false)
})

test('no session is valid when ADMIN_PASSWORD is unset', async () => {
  const token = await createSessionToken({})
  assert.equal(await isAuthenticated(withCookie(`admin_session=${token}`), {}), false)
})

test('pages keep stored text inside the JSON-LD block', async () => {
  const attack = '</script><script>alert(1)</script>'
  const row = { id: '1', line1: attack, line2: 'b', line3: 'c', song_title: attack, song_artist: `Abc ${attack}` }
  const context = { env: { DB: fakeDB([row]) }, waitUntil() {} }
  for (const response of [
    await haikuPage({ ...context, params: { id: '1' } }),
    await artistPage({ ...context, params: { slug: 'abc' } }),
  ]) {
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.ok(!html.includes('<script>alert(1)'))
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]
    assert.ok(JSON.parse(json).name.includes(attack))
  }
})

test('saving a haiku validates its fields', async () => {
  const good = { id: crypto.randomUUID(), haiku: ['a', 'b', 'c'], song: { title: 't', artist: 'x' }, isExact: true }
  const save = async body => (await saveHaiku({ env: { DB: sqliteD1() }, request: post(body), waitUntil() {} })).status
  assert.equal(await save(good), 200)
  assert.equal(await save({ ...good, song: null }), 200)
  assert.equal(await save({ ...good, id: '</loc>' }), 400)
  assert.equal(await save({ ...good, haiku: ['a', {}, 'c'] }), 400)
  assert.equal(await save({ ...good, haiku: ['a', 'b', 'c'.repeat(301)] }), 400)
})

test('lyrics only fetches Genius pages', async t => {
  const fetched = t.mock.method(globalThis, 'fetch', async () =>
    new Response('<div data-lyrics-container="true">hello there</div>'))
  const get = async url => (await lyrics({ env, waitUntil() {}, request: new Request(`https://x/?url=${encodeURIComponent(url)}`) })).status
  for (const url of ['https://example.com/', 'http://genius.com/a', 'https://genius.com.evil.com/', 'https://genius.com@evil.com/', 'nope']) {
    assert.equal(await get(url), 400)
  }
  assert.equal(fetched.mock.callCount(), 0)
  assert.equal(await get('https://genius.com/Song-lyrics'), 200)
})

test('artist slugs find names with punctuation, on whole words', () => {
  for (const name of ['JAY-Z', 'R.E.M.', 'a-ha', "Guns N' Roses", 'AC/DC', 'Beyoncé', 'Taylor Swift']) {
    assert.deepEqual(matchArtists(['Someone Else', name], slugifyArtist(name)), [name])
  }
  assert.deepEqual(matchArtists(['Drake & 21 Savage', 'Drakeo', 'Drake'], 'drake'), ['Drake', 'Drake & 21 Savage'])
  assert.deepEqual(matchArtists(['宇多田ヒカル'], ''), [])
})
