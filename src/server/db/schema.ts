import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'user'] })
    .notNull()
    .default('user'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export const sessions = pgTable(
  'sessions',
  {
    /** sha256(token) — the raw token only ever lives in the cookie */
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
)

export const downloadTokens = pgTable(
  'download_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** sha256(token) — the raw token only ever lives in the link */
    tokenHash: text('token_hash').notNull().unique(),
    /** path relative to STORAGE_ROOT */
    path: text('path').notNull(),
    fileName: text('file_name').notNull(),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    usedBy: uuid('used_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    usedIp: text('used_ip'),
  },
  (t) => [index('download_tokens_expires_at_idx').on(t.expiresAt)],
)

export type User = typeof users.$inferSelect
export type PublicUser = Pick<User, 'id' | 'username' | 'role'>
