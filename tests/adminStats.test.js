import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionToken } from '../lib/adminAuth.js'
import { onRequestGet as analytics } from '../functions/api/admin/analytics.js'
import { onRequestGet as stats } from '../functions/api/admin/stats.js'
import { onRequestGet as haikus } from '../functions/api/haikus.js'
import { DAY, listDays } from '../lib/days.js'
import { syncTraffic, syncTrafficIfDue } from '../lib/traffic.js'
import { sqliteD1 } from './sqliteD1.js'

const utcDay = offset => new Date(Date.now() - offset * DAY).toISOString().slice(0, 10)

async function call(handler, env, range = '7') {
  env.ADMIN_PASSWORD = 'pw'
  const headers = { Cookie: `admin_session=${await createSessionToken(env)}` }
  return handler({ env, waitUntil() {}, request: new Request(`https://x/?range=${range}`, { headers }) })
}

test('stats match the database', async () => {
  const env = { DB: sqliteD1() }
  const haiku = (id, title, artist, exact, age) => env.DB
    .prepare('INSERT INTO haikus VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, 'a', 'b', 'c', title, artist, exact, Date.now() - age * DAY).run()
  const event = (type, data, age) => env.DB
    .prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)')
    .bind(type, data && JSON.stringify(data), Date.now() - age * DAY).run()

  await haiku('1', 'Hello', 'Adele', 1, 0)
  await haiku('2', 'Hello', 'Adele', 1, 2)
  await haiku('3', 'Solo', null, 0, 30)
  await event('search', { query: 'x' }, 0)
  await event('search', { query: 'y' }, 3)
  await event('error', null, 0)
  await event('permalink_view', { id: '1', song_title: 'Hello', song_artist: 'Adele' }, 0)
  await event('permalink_view', { id: '1', song_title: 'Hello', song_artist: 'Adele' }, 5)
  await event('permalink_view', { id: '3', song_title: 'Solo', song_artist: null }, 5)
  await event('artist_view', { slug: 'adele', artist: 'Adele' }, 5)
  await event('og_request', { id: '1' }, 0)

  const response = await call(stats, env)
  assert.equal(response.status, 200)
  const { byDay, haikus, content, events } = await response.json()

  assert.equal(haikus.total, 3)
  assert.deepEqual([haikus.exactCount, haikus.approximateCount], [2, 1])
  assert.deepEqual(byDay, [6, 5, 4, 3, 2, 1, 0].map(n => ({
    day: utcDay(n),
    haikus: { 0: 1, 2: 1 }[n] || 0,
    searches: { 0: 1, 3: 1 }[n] || 0,
    pageViews: { 0: 1, 5: 3 }[n] || 0,
  })))
  for (const [range, length] of [['30', 30], ['90', 90], ['all', 31], ['junk', 7]]) {
    const result = await (await call(stats, env, range)).json()
    assert.equal(result.byDay.length, length)
    assert.equal(result.byDay.at(-1).day, utcDay(0))
  }
  assert.deepEqual(haikus.topArtists, [{ name: 'Adele', value: 2 }])
  assert.deepEqual(haikus.topSongs, [{ name: 'Hello - Adele', value: 2 }, { name: 'Solo', value: 1 }])
  assert.deepEqual([content.distinctArtists, content.distinctSongs], [1, 1])
  assert.deepEqual([content.permalinkViewsTotal, content.permalinkViewsToday], [3, 1])
  assert.deepEqual([content.artistViewsTotal, content.artistViewsToday], [1, 0])
  assert.deepEqual([content.ogRequestsTotal, content.ogRequestsToday], [1, 1])
  assert.deepEqual(content.topPermalinks, [{ name: 'Hello - Adele', value: 2 }, { name: 'Solo', value: 1 }])
  assert.deepEqual(content.topArtistPages, [{ name: 'Adele', value: 1 }])
  assert.deepEqual([events.searchesToday, events.errorsToday, events.recent.length], [1, 1, 8])
})

// Stands in for Cloudflare, which rejects queries going back further than `maxDays`
function mockCloudflare(t, { maxDays = 1000, visitors = () => 2 } = {}) {
  t.mock.method(console, 'error', () => {})
  const state = { maxDays, asked: [], down: false }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (state.offline) throw new TypeError('fetch failed')
    const { query, variables: { since, until } } = JSON.parse(options.body)
    const days = listDays(since, until)
    state.asked.push(days.length)
    assert.match(query, new RegExp(`limit: ${days.length}\\s`))
    if (state.down || days.length > state.maxDays) return Response.json({ data: null, errors: [{ message: 'no' }] })
    const dailyData = days.map(date => ({
      dimensions: { date },
      sum: { requests: 10, pageViews: 5, countryMap: [{ clientCountryName: 'US', requests: 4 }], browserMap: [{ uaBrowserFamily: 'Chrome', pageViews: 3 }] },
      uniq: { uniques: visitors() },
    }))
    return Response.json({ data: { viewer: { zones: [{ dailyData }] } } })
  })
  return state
}
const trafficEnv = () => ({ DB: sqliteD1({ schema: '' }), CF_API_TOKEN: 't', CF_ZONE_ID: 'z' })

test('traffic is saved and added up for each range', async t => {
  const cloudflare = mockCloudflare(t)
  const env = trafficEnv()
  const week = await (await call(analytics, env)).json()
  assert.deepEqual([week.byDay[0].date, week.byDay.at(-1).date, week.byDay.length], [utcDay(6), utcDay(0), 7])
  assert.deepEqual(week.totals, { requests: 70, pageViews: 35, visitors: 14 })
  assert.deepEqual(week.countries, [{ name: 'US', value: 28 }])
  assert.deepEqual(week.browsers, [{ name: 'Chrome', value: 21 }])
  assert.equal((await (await call(analytics, env, '90')).json()).byDay.length, 90)
  assert.equal((await (await call(analytics, env, 'all')).json()).byDay.length, 364)
  assert.deepEqual(cloudflare.asked, [364, 2, 2]) // full history once, then only recent days
})

test('traffic sync goes back as far as the plan allows', async t => {
  const cloudflare = mockCloudflare(t, { maxDays: 30 })
  const result = await (await call(analytics, trafficEnv(), 'all')).json()
  assert.deepEqual(cloudflare.asked, [364, 30])
  assert.equal(result.byDay.length, 30)
  assert.equal(result.syncFailed, false)
})

test('a network error never cuts the first sync short', async t => {
  const cloudflare = mockCloudflare(t)
  const env = trafficEnv()
  cloudflare.offline = true
  await assert.rejects(syncTraffic(env))
  cloudflare.offline = false
  await syncTraffic(env)
  assert.deepEqual(cloudflare.asked, [364])
})

test('saved traffic survives Cloudflare failing, and missed days are backfilled', async t => {
  let visitors = 1
  const cloudflare = mockCloudflare(t, { visitors: () => visitors })
  const env = trafficEnv()
  await syncTraffic(env, Date.now() - 10 * DAY)
  cloudflare.down = true
  const old = await (await call(analytics, env, 'all')).json()
  assert.equal(old.syncFailed, true)
  assert.equal(old.totals.visitors, 364)
  assert.equal(old.byDay.at(-1).visitors, null)
  cloudflare.down = false
  visitors = 3
  const { byDay } = await (await call(analytics, env, '30')).json()
  assert.equal(byDay.length, 30)
  assert.deepEqual(byDay.slice(-13).map(d => d.visitors), [1, ...Array(12).fill(3)])
})

test('homepage visits trigger one traffic sync per interval', async t => {
  const cloudflare = mockCloudflare(t)
  const env = { ...trafficEnv(), DB: sqliteD1() }
  const pending = []
  const visit = () => haikus({ env, waitUntil: promise => pending.push(promise) })
  assert.equal((await visit()).status, 200)
  await Promise.all([visit(), visit()])
  await Promise.all(pending)
  assert.equal(cloudflare.asked.length, 1)
  await syncTrafficIfDue(env, Date.now() + 4 * 60 * 60 * 1000)
  assert.equal(cloudflare.asked.length, 2)
})
