import { createFileRoute } from '@tanstack/react-router'
import { sql } from 'drizzle-orm'
import { getDb } from '#/server/db.server'
import { storageRoot } from '#/server/storage.server'

export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const db = await getDb()
          await db.execute(sql`select 1`)
          await storageRoot()
          return Response.json({ ok: true })
        } catch (err) {
          console.error('health check failed:', err)
          return Response.json({ ok: false }, { status: 503 })
        }
      },
    },
  },
})
