// Per-visitor rate limits, counted in D1 over fixed time windows.
// IPs are stored only as keyed hashes, and expired rows are deleted.

import { withTable } from './db.js'

const MINUTE = 60 * 1000

export const LIMITS = {
  login: { max: 10, windowMs: 15 * MINUTE, failClosed: true },
  save: { max: 30, windowMs: 10 * MINUTE },
  track: { max: 120, windowMs: 10 * MINUTE },
  search: { max: 60, windowMs: 10 * MINUTE },
  lyrics: { max: 150, windowMs: 10 * MINUTE }, // one random-artist click can use 10
}

const CREATE_TABLE = `
  CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`

// Counts the request and returns a row, or changes nothing and returns no row
// when the limit is used up. A single statement, so parallel requests can't race.
const TAKE = `
  INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2)
  ON CONFLICT(key) DO UPDATE SET
    count = CASE WHEN expires_at <= ?3 THEN 1 ELSE count + 1 END,
    expires_at = CASE WHEN expires_at <= ?3 THEN ?2 ELSE expires_at END
  WHERE expires_at <= ?3 OR count < ?4
  RETURNING count`

/** An IPv6 visitor usually controls a whole /64, so count it as one address. */
export function clientNetwork(ip) {
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.toLowerCase().split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length)
  return [...start, ...Array(zeros).fill('0'), ...end]
    .slice(0, 4)
    .map(group => group.replace(/^0+(?=.)/, ''))
    .join(':')
}

/** Use one of `max` slots for this key per time window. False if none are left. */
export async function takeSlot(env, key, max, windowMs, now = Date.now()) {
  const row = await withTable(env, CREATE_TABLE, () =>
    env.DB.prepare(TAKE).bind(key, now + windowMs, now, max).first())
  return Boolean(row)
}

async function getKey(name, request, env) {
  const encoder = new TextEncoder()
  const secret = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`rate-limit:${env.ADMIN_PASSWORD || ''}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const network = clientNetwork(request.headers.get('CF-Connecting-IP') || 'unknown')
  const hash = await crypto.subtle.sign('HMAC', secret, encoder.encode(network))
  const hex = Array.from(new Uint8Array(hash).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('')
  return `${name}:${hex}`
}

/**
 * Count this request against LIMITS[name]. Returns a 429 response to send when
 * the visitor is over the limit, or null to carry on. If the database fails,
 * requests are allowed, except for limits marked failClosed.
 */
export async function rateLimit(context, name, now = Date.now()) {
  const { env, request } = context
  const { max, windowMs, failClosed } = LIMITS[name]

  try {
    const key = await getKey(name, request, env)
    const allowed = await takeSlot(env, key, max, windowMs, now)

    // Clear out expired rows now and then
    if (allowed && Math.random() < 0.01) {
      context.waitUntil(
        env.DB.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').bind(now).run().catch(() => {})
      )
    }

    if (allowed) return null
  } catch (error) {
    console.error('Rate limit error:', error)
    if (!failClosed) return null
    return Response.json({ error: 'Temporarily unavailable' }, { status: 503 })
  }

  return Response.json(
    { error: 'Too many requests. Please try again in a few minutes.' },
    { status: 429, headers: { 'Retry-After': String(windowMs / 1000) } }
  )
}
