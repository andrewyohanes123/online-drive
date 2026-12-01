/**
 * Database bootstrap shared by the app (auto-create + auto-migrate on startup)
 * and the `npm run db:*` CLI (scripts/db.ts).
 *
 * Imports use explicit `.ts` extensions so this file also runs directly under
 * Node's built-in TypeScript support, without the bundler.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { env } from './env.server.ts'

type Log = (message: string) => void
const defaultLog: Log = (m) => console.info(`[db] ${m}`)

/** Arbitrary constant: serialises migrations across concurrently starting instances. */
const MIGRATION_LOCK_ID = 727_274_001

export function connectionOptions(database?: string) {
  const e = env()
  return {
    host: e.DB_HOST,
    port: e.DB_PORT,
    username: e.DB_USER,
    password: e.DB_PASS,
    database: database ?? e.DB_NAME,
    onnotice: () => {},
  }
}

function pgCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String(err.code)
    : undefined
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`
}

/** Like `sequelize db:create`: creates DB_NAME if it does not exist. Returns true if created. */
export async function ensureDatabase(log: Log = defaultLog): Promise<boolean> {
  const e = env()

  // Normal case: the database exists and we can connect to it.
  const probe = postgres({ ...connectionOptions(), max: 1 })
  try {
    await probe`select 1`
    return false
  } catch (err) {
    if (pgCode(err) !== '3D000') throw err // 3D000 = database does not exist
  } finally {
    await probe.end({ timeout: 5 })
  }

  // Missing: connect to the maintenance database and create it.
  const admin = postgres({
    ...connectionOptions(e.DB_MAINTENANCE_DB),
    max: 1,
  })
  try {
    await admin.unsafe(`create database ${quoteIdent(e.DB_NAME)}`)
    log(`created database "${e.DB_NAME}"`)
    return true
  } catch (err) {
    if (pgCode(err) === '42P04') return false // created concurrently by another instance
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(
      `Database "${e.DB_NAME}" does not exist and could not be created automatically (${reason}). ` +
        `Create it manually or give "${e.DB_USER}" the CREATEDB privilege.`,
    )
  } finally {
    await admin.end({ timeout: 5 })
  }
}

interface JournalEntry {
  idx: number
  when: number
  tag: string
}

function readJournal(): Array<JournalEntry> {
  const file = path.join(env().MIGRATIONS_DIR, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(file, 'utf8')) as {
    entries: Array<JournalEntry>
  }
  return journal.entries
}

/** Timestamp of the newest applied migration (0 if none / table missing). */
async function lastAppliedAt(sql: postgres.Sql): Promise<number> {
  const [{ exists }] = await sql<
    Array<{ exists: boolean }>
  >`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`
  if (!exists) return 0
  const [row] = await sql<
    Array<{ last: string | null }>
  >`select max(created_at)::text as last from drizzle.__drizzle_migrations`
  return row.last ? Number(row.last) : 0
}

/** Like `sequelize db:migrate`: applies pending migrations from MIGRATIONS_DIR. Returns applied tags. */
export async function migrateDatabase(
  log: Log = defaultLog,
): Promise<Array<string>> {
  // single connection, so the session-level advisory lock covers every statement
  const sql = postgres({ ...connectionOptions(), max: 1 })
  try {
    await sql.unsafe(`select pg_advisory_lock(${MIGRATION_LOCK_ID})`)
    const before = await lastAppliedAt(sql)
    await migrate(drizzle(sql), { migrationsFolder: env().MIGRATIONS_DIR })
    const applied = readJournal()
      .filter((m) => m.when > before)
      .map((m) => m.tag)
    log(
      applied.length
        ? `applied ${applied.length} migration(s): ${applied.join(', ')}`
        : 'schema is up to date',
    )
    return applied
  } finally {
    await sql.end({ timeout: 5 }) // closing the session releases the lock
  }
}

/** Like `sequelize db:migrate:status`. */
export async function migrationStatus(): Promise<
  Array<{ tag: string; applied: boolean }>
> {
  const sql = postgres({ ...connectionOptions(), max: 1 })
  try {
    const last = await lastAppliedAt(sql)
    return readJournal().map((m) => ({ tag: m.tag, applied: m.when <= last }))
  } finally {
    await sql.end({ timeout: 5 })
  }
}
