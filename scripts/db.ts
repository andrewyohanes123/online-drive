/**
 * Database CLI (sequelize-cli style). Runs directly with Node's built-in TypeScript support.
 *
 *   npm run db:create    create DB_NAME if it does not exist      (sequelize db:create)
 *   npm run db:migrate   apply pending migrations                 (sequelize db:migrate)
 *   npm run db:status    list migrations and whether they ran     (sequelize db:migrate:status)
 *   npm run db:setup     create + migrate
 *   npm run db:generate  diff src/server/db/schema.ts → new SQL migration (drizzle-kit)
 */
import { env } from '../src/server/env.server.ts'
import {
  ensureDatabase,
  migrateDatabase,
  migrationStatus,
} from '../src/server/migrate.server.ts'

const log = (m: string) => console.log(m)

async function create() {
  const created = await ensureDatabase(log)
  if (!created) log(`database "${env().DB_NAME}" already exists`)
}

async function status() {
  const rows = await migrationStatus()
  if (rows.length === 0) return log('no migrations found')
  for (const r of rows) log(`${r.applied ? 'up  ' : 'down'}  ${r.tag}`)
  const pending = rows.filter((r) => !r.applied).length
  log(
    pending ? `\n${pending} pending migration(s)` : '\nall migrations applied',
  )
}

const commands: Record<string, () => Promise<unknown>> = {
  create,
  migrate: () => migrateDatabase(log),
  status,
  setup: async () => {
    await create()
    await migrateDatabase(log)
  },
}

const name = process.argv[2] ?? ''
const command = commands[name] as (() => Promise<unknown>) | undefined

if (!command) {
  console.error(
    `usage: node scripts/db.ts <${Object.keys(commands).join('|')}>`,
  )
  process.exit(1)
}

const e = env()
log(`→ ${e.DB_USER}@${e.DB_HOST}:${e.DB_PORT}/${e.DB_NAME}`)

try {
  await command()
} catch (err) {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err).code)
      : ''
  if (code === '3D000') {
    console.error(
      `database "${e.DB_NAME}" does not exist — run: npm run db:create`,
    )
  } else {
    console.error(err instanceof Error ? err.message : err)
  }
  process.exit(1)
}
