import fs from 'node:fs/promises'
import { Readable } from 'node:stream'
import { createFileRoute } from '@tanstack/react-router'
import { and, eq, gt, isNull } from 'drizzle-orm'
import {
  clientIp,
  getSessionUserFromRequest,
  sha256,
} from '#/server/auth.server'
import { getDb } from '#/server/db.server'
import { downloadTokens } from '#/server/db/schema'
import { contentDisposition, redirectTo } from '#/server/http.server'
import { resolveFile } from '#/server/storage.server'

const invalid = (reason: 'invalid' | 'used' | 'expired' | 'missing') =>
  redirectTo(`/link-invalid?reason=${reason}`)

/**
 * GET /d/<token> — single-use download link.
 *
 * 1. Requires a signed-in session (otherwise → login, token untouched).
 * 2. The file is opened *before* the token is burned, so a missing file never wastes a link.
 * 3. The token is claimed with one atomic UPDATE … WHERE used_at IS NULL, so two concurrent
 *    requests can never both succeed.
 */
export const Route = createFileRoute('/d/$token')({
  server: {
    handlers: {
      // HEAD (link unfurlers, download managers probing) never consumes the link.
      HEAD: () =>
        new Response(null, {
          status: 204,
          headers: { 'Cache-Control': 'no-store' },
        }),

      GET: async ({ request, params }) => {
        const token = params.token
        const user = await getSessionUserFromRequest(request)
        if (!user) {
          return redirectTo(
            `/login?redirect=${encodeURIComponent(`/d/${token}`)}`,
          )
        }

        const db = await getDb()
        const hash = sha256(token)
        const row = (
          await db
            .select()
            .from(downloadTokens)
            .where(eq(downloadTokens.tokenHash, hash))
            .limit(1)
        ).at(0)
        if (!row) return invalid('invalid')
        if (row.usedAt) return invalid('used')
        if (row.expiresAt.getTime() <= Date.now()) return invalid('expired')

        let handle: fs.FileHandle
        let fileName: string
        try {
          const file = await resolveFile(row.path)
          handle = await fs.open(file.abs, 'r')
          fileName = file.name
        } catch {
          return invalid('missing')
        }

        const claimed = await db
          .update(downloadTokens)
          .set({ usedAt: new Date(), usedBy: user.id, usedIp: clientIp() })
          .where(
            and(
              eq(downloadTokens.id, row.id),
              isNull(downloadTokens.usedAt),
              gt(downloadTokens.expiresAt, new Date()),
            ),
          )
          .returning({ id: downloadTokens.id })
        if (claimed.length === 0) {
          await handle.close()
          return invalid('used')
        }

        const stat = await handle.stat()
        const body = Readable.toWeb(
          handle.createReadStream({ autoClose: true }),
        ) as ReadableStream<Uint8Array>
        return new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(stat.size),
            'Content-Disposition': contentDisposition('attachment', fileName),
            'Cache-Control': 'no-store, private',
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
          },
        })
      },
    },
  },
})
