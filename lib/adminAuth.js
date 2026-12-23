// Stateless admin sessions: "<expiry>.<hmac>", signed with a key derived from
// ADMIN_PASSWORD. Changing the password invalidates every existing session.

const COOKIE_NAME = 'admin_session'
export const SESSION_SECONDS = 86400

const encoder = new TextEncoder()

function getKey(env) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(`admin-session:${env.ADMIN_PASSWORD}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export async function createSessionToken(env, now = Date.now()) {
  const expires = String(now + SESSION_SECONDS * 1000)
  const signature = await crypto.subtle.sign('HMAC', await getKey(env), encoder.encode(expires))
  const hex = Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('')
  return `${expires}.${hex}`
}

export async function isAuthenticated(request, env, now = Date.now()) {
  if (!env.ADMIN_PASSWORD) return false

  const cookies = (request.headers.get('Cookie') || '').split(';').map(c => c.trim())
  const session = cookies.find(c => c.startsWith(`${COOKIE_NAME}=`))
  const match = session?.slice(COOKIE_NAME.length + 1).match(/^(\d{1,15})\.([0-9a-f]{64})$/)
  if (!match) return false

  const [, expires, hex] = match
  if (Number(expires) <= now) return false

  const signature = Uint8Array.from(hex.match(/../g), h => parseInt(h, 16))
  return crypto.subtle.verify('HMAC', await getKey(env), signature, encoder.encode(expires))
}
