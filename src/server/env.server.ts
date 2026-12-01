import { existsSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

// Local dev / `npm start`: pick up .env. In Docker the file is absent and real env vars are used.
// loadEnvFile never overrides variables that are already set.
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) =>
      v === undefined || v === '' ? fallback : v === 'true' || v === '1',
    )

const schema = z.object({
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_USER: z.string().min(1),
  DB_PASS: z.string().default(''),
  DB_NAME: z.string().min(1),
  /** create DB_NAME on startup if it does not exist */
  DB_AUTO_CREATE: bool(true),
  /** apply pending migrations on startup */
  DB_AUTO_MIGRATE: bool(true),
  /** database used to issue CREATE DATABASE */
  DB_MAINTENANCE_DB: z.string().min(1).default('postgres'),
  STORAGE_ROOT: z.string().default('./storage'),
  MIGRATIONS_DIR: z.string().default('./drizzle'),
  DOWNLOAD_LINK_TTL_HOURS: z.coerce.number().positive().default(24),
  SESSION_TTL_DAYS: z.coerce.number().positive().default(30),
  COOKIE_SECURE: bool(false),
})

type Env = Omit<z.infer<typeof schema>, 'STORAGE_ROOT' | 'MIGRATIONS_DIR'> & {
  STORAGE_ROOT: string
  MIGRATIONS_DIR: string
}

let cached: Env | undefined

export function env(): Env {
  if (cached) return cached
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join(', ')
    throw new Error(`Invalid environment configuration: ${issues}`)
  }
  cached = {
    ...parsed.data,
    STORAGE_ROOT: path.resolve(parsed.data.STORAGE_ROOT),
    MIGRATIONS_DIR: path.resolve(parsed.data.MIGRATIONS_DIR),
  }
  return cached
}
