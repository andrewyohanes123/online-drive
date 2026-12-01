import { createServerFn } from '@tanstack/react-start'
import { and, asc, count, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { hashPassword } from '../auth.server'
import { getDb } from '../db.server'
import { sessions, users } from '../db/schema'
import { adminMiddleware } from '../middleware'
import { passwordSchema, usernameSchema } from '#/lib/validation'

export const listUsers = createServerFn({ method: 'GET' })
  .middleware([adminMiddleware])
  .handler(async () => {
    const db = await getDb()
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.username))
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
  })

export const createUser = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(
    z.object({
      username: usernameSchema,
      password: passwordSchema,
      role: z.enum(['admin', 'user']),
    }),
  )
  .handler(async ({ data }) => {
    const db = await getDb()
    const existing = (
      await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, data.username))
    ).at(0)
    if (existing) throw new Error(`User "${data.username}" already exists`)
    await db.insert(users).values({
      username: data.username,
      role: data.role,
      passwordHash: await hashPassword(data.password),
    })
    return { ok: true }
  })

export const resetUserPassword = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(z.object({ id: z.uuid(), password: passwordSchema }))
  .handler(async ({ data }) => {
    const db = await getDb()
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(data.password) })
      .where(eq(users.id, data.id))
    // sign the user out everywhere
    await db.delete(sessions).where(eq(sessions.userId, data.id))
    return { ok: true }
  })

export const setUserRole = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(z.object({ id: z.uuid(), role: z.enum(['admin', 'user']) }))
  .handler(async ({ data, context }) => {
    if (data.id === context.user.id)
      throw new Error('You cannot change your own role')
    const db = await getDb()
    await db.update(users).set({ role: data.role }).where(eq(users.id, data.id))
    return { ok: true }
  })

export const deleteUser = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    if (data.id === context.user.id)
      throw new Error('You cannot delete yourself')
    const db = await getDb()
    const target = (
      await db
        .select({ role: users.role })
        .from(users)
        .where(eq(users.id, data.id))
    ).at(0)
    if (!target) return { ok: true }
    if (target.role === 'admin') {
      const [{ n }] = await db
        .select({ n: count() })
        .from(users)
        .where(and(eq(users.role, 'admin'), ne(users.id, data.id)))
      if (n === 0) throw new Error('Cannot delete the last admin')
    }
    await db.delete(users).where(eq(users.id, data.id))
    return { ok: true }
  })
