import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionToken } from '../lib/adminAuth.js'
import { onRequestGet as analytics } from '../functions/api/admin/analytics.js'
import { onRequestGet as stats } from '../functions/api/admin/stats.js'
import { sqliteD1 } from './sqliteD1.js'

const DAY = 24 * 60 * 60 * 1000
const utcDay = offset => new Date(Date.now() - offset * DAY).toISOString().slice(0, 10)

async function call(handler, env) {
  env.ADMIN_PASSWORD = 'pw'
  const headers = { Cookie: `admin_session=${await createSessionToken(env)}` }
  return handler({ env, request: new Request('https://x/', { headers }) })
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
  const { haikus, content, events } = await response.json()

  assert.equal(haikus.total, 3)
  assert.deepEqual([haikus.exactCount, haikus.approximateCount], [2, 1])
  assert.deepEqual(haikus.byDay, [6, 5, 4, 3, 2, 1, 0].map(n => ({ day: utcDay(n), count: n === 0 || n === 2 ? 1 : 0 })))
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

test('traffic covers 7 days including today, and adds up', async t => {
  let variables
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    variables = JSON.parse(options.body).variables
    const dailyData = [1, 0].map(n => ({
      dimensions: { date: utcDay(n) },
      sum: { requests: 10, pageViews: 5, countryMap: [{ clientCountryName: 'US', requests: 4 }], browserMap: [{ uaBrowserFamily: 'Chrome', pageViews: 3 }] },
      uniq: { uniques: 2 },
    }))
    return Response.json({ data: { viewer: { zones: [{ dailyData }] } } })
  })
  const result = await (await call(analytics, { CF_API_TOKEN: 't', CF_ZONE_ID: 'z' })).json()
  assert.deepEqual([variables.since, variables.until], [utcDay(6), utcDay(0)])
  assert.deepEqual(result.totals, { requests: 20, pageViews: 10, visitors: 4 })
  assert.deepEqual(result.countries, [{ name: 'US', value: 8 }])
  assert.deepEqual(result.browsers, [{ name: 'Chrome', value: 6 }])
})
