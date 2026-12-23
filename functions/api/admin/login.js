// POST /api/admin/login - Authenticate admin user

import { createSessionToken, isAuthenticated, SESSION_SECONDS } from '../../../lib/adminAuth.js'
import { rateLimit } from '../../../lib/rateLimit.js'

export async function onRequestPost(context) {
  const { env, request } = context

  const limited = await rateLimit(context, 'login')
  if (limited) return limited

  try {
    const { password } = await request.json()

    if (!password || password !== env.ADMIN_PASSWORD) {
      return Response.json({ error: 'Invalid password' }, { status: 401 })
    }

    const token = await createSessionToken(env)

    return new Response(JSON.stringify({ success: true }), {
      headers: {
        'Set-Cookie': `admin_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`,
        'Content-Type': 'application/json'
      }
    })
  } catch (error) {
    console.error('Login error:', error)
    return Response.json({ error: 'Login failed' }, { status: 500 })
  }
}

// GET /api/admin/login - Check if authenticated
export async function onRequestGet(context) {
  const { env, request } = context

  return Response.json({ authenticated: await isAuthenticated(request, env) })
}

// POST /api/admin/login with action=logout - Clear session
export async function onRequestDelete() {
  return new Response(JSON.stringify({ success: true }), {
    headers: {
      'Set-Cookie': 'admin_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0',
      'Content-Type': 'application/json'
    }
  })
}
