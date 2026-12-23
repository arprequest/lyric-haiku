// Cloudflare only keeps traffic data for a limited time, so daily totals are
// copied into D1. Pages has no scheduled jobs: ordinary visits trigger the copy.

import { DAY, toDay } from './days.js'
import { withTable } from './db.js'
import { takeSlot } from './rateLimit.js'

const SYNC_INTERVAL = 3 * 60 * 60 * 1000
const FIRST_SYNC_DAYS = 364
const ROWS_PER_INSERT = 100
const MAX_COUNTRIES = 50

const CREATE_TABLE = `
  CREATE TABLE IF NOT EXISTS traffic_days (
    day TEXT PRIMARY KEY,
    requests INTEGER NOT NULL,
    page_views INTEGER NOT NULL,
    visitors INTEGER NOT NULL,
    countries TEXT NOT NULL,
    browsers TEXT NOT NULL
  )`

const trafficQuery = limit => `
  query GetZoneAnalytics($zoneTag: String!, $since: String!, $until: String!) {
    viewer {
      zones(filter: { zoneTag: $zoneTag }) {
        dailyData: httpRequests1dGroups(
          limit: ${limit}
          filter: { date_geq: $since, date_leq: $until }
          orderBy: [date_ASC]
        ) {
          sum {
            requests
            pageViews
            countryMap {
              clientCountryName
              requests
            }
            browserMap {
              uaBrowserFamily
              pageViews
            }
          }
          uniq {
            uniques
          }
          dimensions {
            date
          }
        }
      }
    }
  }
`

export const isTrafficConfigured = env => Boolean(env.CF_API_TOKEN && env.CF_ZONE_ID)

class QueryRejected extends Error {}

async function fetchDays(env, days, now) {
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.CF_API_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      query: trafficQuery(days),
      variables: {
        zoneTag: env.CF_ZONE_ID,
        since: toDay(now - (days - 1) * DAY),
        until: toDay(now)
      }
    })
  })
  const { data, errors } = await response.json()
  if (errors?.length) throw new QueryRejected(`Cloudflare analytics: ${JSON.stringify(errors)}`)
  const zone = data?.viewer?.zones?.[0]
  if (!zone) throw new Error('Cloudflare analytics: zone not found')
  return zone.dailyData || []
}

async function saveDays(env, dailyData) {
  const rows = dailyData.filter(day => day.dimensions?.date).map(day => ({
    day: day.dimensions.date,
    requests: day.sum?.requests || 0,
    pageViews: day.sum?.pageViews || 0,
    visitors: day.uniq?.uniques || 0,
    countries: Object.fromEntries((day.sum?.countryMap || [])
      .sort((a, b) => b.requests - a.requests)
      .slice(0, MAX_COUNTRIES)
      .map(c => [c.clientCountryName, c.requests])),
    browsers: Object.fromEntries((day.sum?.browserMap || [])
      .map(b => [b.uaBrowserFamily || 'Unknown', b.pageViews])),
  }))

  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    await env.DB.prepare(`
      INSERT INTO traffic_days (day, requests, page_views, visitors, countries, browsers)
      SELECT value ->> 'day', value ->> 'requests', value ->> 'pageViews',
             value ->> 'visitors', value -> 'countries', value -> 'browsers'
      FROM json_each(?)
      WHERE true
      ON CONFLICT(day) DO UPDATE SET
        requests = excluded.requests,
        page_views = excluded.page_views,
        visitors = excluded.visitors,
        countries = excluded.countries,
        browsers = excluded.browsers
    `).bind(JSON.stringify(rows.slice(i, i + ROWS_PER_INSERT))).run()
  }
}

/** Copy every day since the last saved one, or as far back as Cloudflare allows. */
export async function syncTraffic(env, now = Date.now()) {
  const latest = await withTable(env, CREATE_TABLE, () =>
    env.DB.prepare('SELECT MAX(day) AS day FROM traffic_days').first())

  // Refetch the last saved day and the one before: they may have been incomplete
  const needed = latest?.day
    ? Math.min(FIRST_SYNC_DAYS, Math.round((Date.parse(toDay(now)) - Date.parse(latest.day)) / DAY) + 2)
    : FIRST_SYNC_DAYS

  // How far back a query may go depends on the Cloudflare plan
  const attempts = [needed, 30, 7].filter((days, i) => i === 0 || days < needed)
  let lastError
  for (const days of attempts) {
    let dailyData
    try {
      dailyData = await fetchDays(env, days, now)
    } catch (error) {
      // Try a shorter range only if Cloudflare refused this one. After a network
      // error, stop: saving a shorter range now would skip the older days for good.
      if (!(error instanceof QueryRejected)) throw error
      lastError = error
      continue
    }
    return saveDays(env, dailyData)
  }
  throw lastError
}

/** Called on ordinary visits. Does nothing if a sync ran recently. */
export async function syncTrafficIfDue(env, now = Date.now()) {
  if (!isTrafficConfigured(env)) return
  try {
    if (await takeSlot(env, 'traffic-sync', 1, SYNC_INTERVAL, now)) await syncTraffic(env, now)
  } catch (error) {
    console.error('Traffic sync error:', error)
  }
}

/** Saved days, oldest first. Pass null for all of them. */
export async function readTraffic(env, days, now = Date.now()) {
  const firstDay = days ? toDay(now - (days - 1) * DAY) : ''
  const { results } = await withTable(env, CREATE_TABLE, () =>
    env.DB.prepare('SELECT * FROM traffic_days WHERE day >= ? ORDER BY day ASC').bind(firstDay).all())
  return results.map(row => ({
    ...row,
    countries: JSON.parse(row.countries),
    browsers: JSON.parse(row.browsers),
  }))
}
