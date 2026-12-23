import test from 'node:test'
import assert from 'node:assert/strict'
import { clientNetwork, LIMITS, rateLimit } from '../lib/rateLimit.js'
import { onRequestPost as login } from '../functions/api/admin/login.js'
import { onRequestPost as saveHaiku } from '../functions/api/haikus.js'
import { onRequestPost as track } from '../functions/api/track.js'
import { sqliteD1 } from './sqliteD1.js'

const contextFor = (env, ip, body) => ({
  env,
  waitUntil() {},
  request: new Request('https://x/', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': ip },
    body: JSON.stringify(body ?? {}),
  }),
})

async function statuses(count, send) {
  const results = await Promise.all(Array.from({ length: count }, send))
  return results.reduce((tally, r) => ({ ...tally, [r.status]: (tally[r.status] || 0) + 1 }), {})
}

test('login stops checking passwords after the limit, per visitor', async () => {
  const env = { ADMIN_PASSWORD: 'right', DB: sqliteD1() }
  const { max } = LIMITS.login
  assert.deepEqual(await statuses(max + 5, () => login(contextFor(env, '1.1.1.1', { password: 'no' }))), { 401: max, 429: 5 })
  assert.equal((await login(contextFor(env, '1.1.1.1', { password: 'right' }))).status, 429)
  assert.equal((await login(contextFor(env, '2.2.2.2', { password: 'right' }))).status, 200)
})

test('saving and tracking are limited separately', async () => {
  const env = { DB: sqliteD1() }
  const haiku = () => ({ id: crypto.randomUUID(), haiku: ['a', 'b', 'c'] })
  assert.deepEqual(
    await statuses(LIMITS.save.max + 1, () => saveHaiku(contextFor(env, '1.1.1.1', haiku()))),
    { 200: LIMITS.save.max, 429: 1 }
  )
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM haikus').first()).n, LIMITS.save.max)
  assert.equal((await track(contextFor(env, '1.1.1.1', { type: 'search', data: { query: 'x' } }))).status, 200)
  assert.equal((await track(contextFor(env, '1.1.1.1', { type: 'search', data: 'x'.repeat(3000) }))).status, 400)
})

test('the limit resets when the window ends', async () => {
  const context = contextFor({ DB: sqliteD1() }, '1.1.1.1')
  const { max, windowMs } = LIMITS.login
  for (let i = 0; i < max; i++) assert.equal(await rateLimit(context, 'login', 1000), null)
  assert.equal((await rateLimit(context, 'login', 1000 + windowMs - 1)).status, 429)
  for (let i = 0; i < max; i++) assert.equal(await rateLimit(context, 'login', 1000 + windowMs), null)
  assert.equal((await rateLimit(context, 'login', 1000 + windowMs)).status, 429)
})

test('creates its table when missing and never stores the raw IP', async () => {
  const env = { DB: sqliteD1({ schema: '' }) }
  assert.equal(await rateLimit(contextFor(env, '1.2.3.4'), 'save'), null)
  const { key } = await env.DB.prepare('SELECT key FROM rate_limits').first()
  assert.match(key, /^save:[0-9a-f]{32}$/)
})

test('when the database fails, login is refused and other requests are allowed', async t => {
  t.mock.method(console, 'error', () => {})
  const context = contextFor({ DB: { prepare() { throw new Error('down') } } }, '1.1.1.1')
  assert.equal((await rateLimit(context, 'login')).status, 503)
  assert.equal(await rateLimit(context, 'search'), null)
})

test('IPv6 visitors are grouped by /64', () => {
  assert.equal(clientNetwork('1.2.3.4'), '1.2.3.4')
  assert.equal(clientNetwork('2001:db8:1:2:aaaa::1'), '2001:db8:1:2')
  assert.equal(clientNetwork('2001:0db8:0001:0002:ffff:1:2:3'), '2001:db8:1:2')
  assert.equal(clientNetwork('2001:db8::1'), '2001:db8:0:0')
})
