import {
  createHash,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
} from 'node:crypto'
import { promisify } from 'node:util'
import {
  deleteCookie,
  getCookie,
  getRequestIP,
  setCookie,
} from '@tanstack/react-start/server'
import { and, eq, gt, lt } from 'drizzle-orm'
import { getDb } from './db.server'
import { env } from './env.server'
import { sessions, users } from './db/schema'
import type { PublicUser } from './db/schema'

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>

export const SESSION_COOKIE = 'od_session'

// ---------------------------------------------------------------------------
// Passwords (scrypt, no native deps)
// ---------------------------------------------------------------------------

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scrypt(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: 64 * 1024 * 1024,
  })
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64'),
    hash.toString('base64'),
  ].join('$')
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [algo, n, r, p, saltB64, hashB64] = stored.split('$')
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false
  const expected = Buffer.from(hashB64, 'base64')
  const actual = await scrypt(
    password,
    Buffer.from(saltB64, 'base64'),
    expected.length,
    { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 },
  )
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function createSession(userId: string): Promise<void> {
  const db = await getDb()
  const token = newToken()
  const ttlMs = env().SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  const expiresAt = new Date(Date.now() + ttlMs)
  await db.insert(sessions).values({ id: sha256(token), userId, expiresAt })
  // opportunistic cleanup of this user's expired sessions
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())))
  setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env().COOKIE_SECURE,
    path: '/',
    maxAge: Math.floor(ttlMs / 1000),
  })
}

export async function destroySession(): Promise<void> {
  const token = getCookie(SESSION_COOKIE)
  if (token) {
    const db = await getDb()
    await db.delete(sessions).where(eq(sessions.id, sha256(token)))
  }
  deleteCookie(SESSION_COOKIE, { path: '/' })
}

async function userForToken(
  token: string | undefined,
): Promise<PublicUser | null> {
  if (!token) return null
  const db = await getDb()
  const rows = await db
    .select({ id: users.id, username: users.username, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())),
    )
    .limit(1)
  return rows[0] ?? null
}

/** For server functions (uses the request context). */
export function getSessionUser(): Promise<PublicUser | null> {
  return userForToken(getCookie(SESSION_COOKIE))
}

/** For raw server-route handlers that receive the Request object. */
export function getSessionUserFromRequest(
  request: Request,
): Promise<PublicUser | null> {
  return userForToken(readCookie(request, SESSION_COOKIE))
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie')
  if (!header) return undefined
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  return undefined
}

export function clientIp(): string | undefined {
  try {
    return getRequestIP({ xForwardedFor: true }) ?? undefined
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------------------
// Login rate limiting (in-memory, per IP + username)
// ---------------------------------------------------------------------------

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 10
const failures = new Map<string, { count: number; resetAt: number }>()

export function isRateLimited(key: string): boolean {
  const entry = failures.get(key)
  if (!entry) return false
  if (entry.resetAt < Date.now()) {
    failures.delete(key)
    return false
  }
  return entry.count >= MAX_FAILURES
}

export function recordFailure(key: string): void {
  const now = Date.now()
  const entry = failures.get(key)
  if (!entry || entry.resetAt < now) {
    failures.set(key, { count: 1, resetAt: now + WINDOW_MS })
  } else {
    entry.count++
  }
  if (failures.size > 10_000) {
    for (const [k, v] of failures) if (v.resetAt < now) failures.delete(k)
  }
}

export function clearFailures(key: string): void {
  failures.delete(key)
}
