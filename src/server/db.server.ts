import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { env } from './env.server'
import {
  connectionOptions,
  ensureDatabase,
  migrateDatabase,
} from './migrate.server'
import * as schema from './db/schema'

function createDb() {
  const client = postgres({ ...connectionOptions(), max: 10 })
  return drizzle(client, { schema })
}

export type Db = ReturnType<typeof createDb>

let ready: Promise<Db> | undefined

/**
 * Returns the DB handle. On first use per process it creates the database if missing
 * (DB_AUTO_CREATE) and applies pending migrations (DB_AUTO_MIGRATE).
 */
export function getDb(): Promise<Db> {
  if (!ready) {
    ready = (async () => {
      const e = env()
      if (e.DB_AUTO_CREATE) await ensureDatabase()
      if (e.DB_AUTO_MIGRATE) await migrateDatabase()
      return createDb()
    })()
    // allow a retry on the next call if e.g. Postgres was not up yet
    ready.catch((err: unknown) => {
      console.error('[db] startup failed:', err)
      ready = undefined
    })
  }
  return ready
}
