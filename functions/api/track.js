// POST /api/track - Log event (no auth, fire-and-forget)

import { rateLimit } from '../../lib/rateLimit.js'

const MAX_DATA_LENGTH = 2000

export async function onRequestPost(context) {
  const { env, request } = context

  const limited = await rateLimit(context, 'track')
  if (limited) return limited

  try {
    const { type, data } = await request.json()

    // Validate event type
    const validTypes = ['search', 'generate', 'error', 'page_view']
    if (!type || !validTypes.includes(type)) {
      return Response.json({ error: 'Invalid event type' }, { status: 400 })
    }

    const json = data ? JSON.stringify(data) : null
    if (json && json.length > MAX_DATA_LENGTH) {
      return Response.json({ error: 'Event data too large' }, { status: 400 })
    }

    // Insert event
    await env.DB.prepare(
      'INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)'
    ).bind(
      type,
      json,
      Date.now()
    ).run()

    return Response.json({ success: true })
  } catch (error) {
    console.error('Track error:', error)
    // Don't fail the request - tracking is best-effort
    return Response.json({ success: true })
  }
}
