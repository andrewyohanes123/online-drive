import { createServerFn } from '@tanstack/react-start'
import { count, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  clearFailures,
  clientIp,
  createSession,
  destroySession,
  getSessionUser,
  hashPassword,
  isRateLimited,
  recordFailure,
  verifyPassword,
} from '../auth.server'
import { getDb } from '../db.server'
import { users } from '../db/schema'
import { authMiddleware } from '../middleware'
import { readUiPrefs } from '../prefs.server'
import { passwordSchema, usernameSchema } from '#/lib/validation'

// Fixed dummy hash so unknown usernames cost the same time as wrong passwords.
const DUMMY_HASH = `scrypt$16384$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`

/** Runs in the root route's beforeLoad (SSR + every navigation): session + UI prefs. */
export const getAuthState = createServerFn({ method: 'GET' }).handler(
  async () => {
    const ui = readUiPrefs()
    const user = await getSessionUser()
    if (user) return { user, needsSetup: false, ui }
    const db = await getDb()
    const [{ n }] = await db.select({ n: count() }).from(users)
    return { user: null, needsSetup: n === 0, ui }
  },
)

export const setupAdmin = createServerFn({ method: 'POST' })
  .validator(z.object({ username: usernameSchema, password: passwordSchema }))
  .handler(async ({ data }) => {
    const db = await getDb()
    const passwordHash = await hashPassword(data.password)
    const created = await db.transaction(async (tx) => {
      // serialise concurrent setup attempts
      await tx.execute(sql`select pg_advisory_xact_lock(424242)`)
      const [{ n }] = await tx.select({ n: count() }).from(users)
      if (n > 0) return null
      const [u] = await tx
        .insert(users)
        .values({ username: data.username, passwordHash, role: 'admin' })
        .returning({ id: users.id })
      return u
    })
    if (!created) throw new Error('Setup has already been completed')
    await createSession(created.id)
    return { ok: true }
  })

export const login = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      username: z.string().trim().toLowerCase().min(1).max(64),
      password: z.string().min(1).max(512),
    }),
  )
  .handler(async ({ data }) => {
    const key = `${clientIp() ?? 'unknown'}|${data.username}`
    if (isRateLimited(key)) {
      throw new Error('Too many failed attempts. Try again in 15 minutes.')
    }
    const db = await getDb()
    const user = (
      await db
        .select()
        .from(users)
        .where(eq(users.username, data.username))
        .limit(1)
    ).at(0)
    const ok = await verifyPassword(
      data.password,
      user?.passwordHash ?? DUMMY_HASH,
    )
    if (!user || !ok) {
      recordFailure(key)
      throw new Error('Invalid username or password')
    }
    clearFailures(key)
    await createSession(user.id)
    return { ok: true }
  })

export const logout = createServerFn({ method: 'POST' }).handler(async () => {
  await destroySession()
  return { ok: true }
})

export const changePassword = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(
    z.object({
      currentPassword: z.string().min(1).max(512),
      newPassword: passwordSchema,
    }),
  )
  .handler(async ({ data, context }) => {
    const db = await getDb()
    const row = (
      await db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, context.user.id))
    ).at(0)
    if (
      !row ||
      !(await verifyPassword(data.currentPassword, row.passwordHash))
    ) {
      throw new Error('Current password is incorrect')
    }
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(data.newPassword) })
      .where(eq(users.id, context.user.id))
    return { ok: true }
  })
