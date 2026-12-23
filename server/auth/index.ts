import { createError, getCookie, getRequestHeader, setCookie, deleteCookie, type H3Event } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'

export type UserRole = 'admin' | 'editor' | 'viewer'

export interface SessionUser {
  id: string
  email: string
  firstName: string
  lastName: string
  role: UserRole
}

const SESSION_COOKIE = 'jumbaliar_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7 // 7 days

function getSecret(): string {
  return process.env.JUMBALIAR_SECRET || 'jumbaliar-dev-secret-change-in-production'
}

function base64UrlEncode(input: string | Uint8Array): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input)
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4)
  return Buffer.from(padded, 'base64').toString('utf8')
}

export async function signToken(payload: { sub: string; role: UserRole; exp?: number }): Promise<string> {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = base64UrlEncode(
    JSON.stringify({
      sub: payload.sub,
      role: payload.role,
      exp: payload.exp ?? Date.now() + SESSION_TTL_MS,
    })
  )
  const data = `${header}.${body}`
  const hasher = new Bun.CryptoHasher('sha256', getSecret())
  hasher.update(data)
  const sig = base64UrlEncode(hasher.digest())
  return `${data}.${sig}`
}

export async function verifyToken(token: string): Promise<{ sub: string; role: UserRole; exp: number } | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [header, body, sig] = parts
    const data = `${header}.${body}`
    const hasher = new Bun.CryptoHasher('sha256', getSecret())
    hasher.update(data)
    const expected = base64UrlEncode(hasher.digest())
    if (sig !== expected) return null
    const parsed = JSON.parse(base64UrlDecode(body)) as { sub: string; role: UserRole; exp: number }
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null
    return parsed
  } catch {
    return null
  }
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: 'argon2id' })
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(password, hash)
}

export function setSessionCookie(event: H3Event, token: string) {
  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: process.env.NODE_ENV === 'production' && process.env.JUMBALIAR_INSECURE_COOKIE !== 'true',
  })
}

export function clearSessionCookie(event: H3Event) {
  deleteCookie(event, SESSION_COOKIE, { path: '/' })
}

export async function getSessionUser(event: H3Event): Promise<SessionUser | null> {
  let token = getCookie(event, SESSION_COOKIE)
  if (!token) {
    const authHeader = getRequestHeader(event, 'authorization')
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim()
    }
  }
  if (!token) return null

  const payload = await verifyToken(token)
  if (!payload) return null

  const db = getDb()
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, payload.sub)).limit(1)
  if (!user || !user.active) return null

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
  }
}

export async function requireAuth(event: H3Event, allowedRoles?: UserRole[]): Promise<SessionUser> {
  const user = await getSessionUser(event)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden: insufficient role' })
  }
  return user
}
