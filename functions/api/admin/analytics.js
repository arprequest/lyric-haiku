// GET /api/admin/analytics?range=7|30|90|all - Traffic from Cloudflare, saved in D1

import { isAuthenticated } from '../../../lib/adminAuth.js'
import { listDays, rangeDays, toDay } from '../../../lib/days.js'
import { isTrafficConfigured, readTraffic, syncTraffic } from '../../../lib/traffic.js'

function topCounts(maps, limit) {
  const totals = {}
  for (const map of maps) {
    for (const [name, count] of Object.entries(map)) totals[name] = (totals[name] || 0) + count
  }
  return Object.entries(totals)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
}

export async function onRequestGet(context) {
  const { env, request } = context

  // Check authentication
  if (!(await isAuthenticated(request, env))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Check if analytics is configured
  if (!isTrafficConfigured(env)) {
    return Response.json({
      configured: false,
      message: 'Cloudflare Analytics not configured. Add CF_API_TOKEN and CF_ZONE_ID environment variables.'
    })
  }

  try {
    // If Cloudflare fails, still show what's saved
    let syncFailed = false
    try {
      await syncTraffic(env)
    } catch (error) {
      console.error('Traffic sync error:', error)
      syncFailed = true
    }

    const rows = await readTraffic(env, rangeDays(request))
    const byDate = new Map(rows.map(row => [row.day, row]))
    const sum = field => rows.reduce((total, row) => total + row[field], 0)

    return Response.json({
      configured: true,
      syncFailed,
      totals: {
        requests: sum('requests'),
        pageViews: sum('page_views'),
        visitors: sum('visitors')
      },
      // Days that were never saved are null, which charts as a gap rather than 0
      byDay: rows.length === 0 ? [] : listDays(rows[0].day, toDay(Date.now())).map(date => ({
        date,
        requests: byDate.get(date)?.requests ?? null,
        pageViews: byDate.get(date)?.page_views ?? null,
        visitors: byDate.get(date)?.visitors ?? null
      })),
      countries: topCounts(rows.map(row => row.countries), 10),
      browsers: topCounts(rows.map(row => row.browsers), 5)
    })
  } catch (error) {
    console.error('Analytics error:', error)
    return Response.json({ error: 'Failed to fetch analytics' }, { status: 500 })
  }
}
