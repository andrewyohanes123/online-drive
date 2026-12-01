import { Readable } from 'node:stream'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { createFileRoute } from '@tanstack/react-router'
import { getSessionUserFromRequest } from '#/server/auth.server'
import { errorResponse, jsonError } from '#/server/http.server'
import { saveUpload } from '#/server/storage.server'

/**
 * PUT /api/upload?dir=<folder>&path=<relative/path/to/file>
 * Body: raw file bytes (streamed straight to disk, never buffered in memory).
 */
export const Route = createFileRoute('/api/upload')({
  server: {
    handlers: {
      PUT: async ({ request }) => {
        // custom header => cross-origin callers need a CORS preflight, which we never grant
        if (request.headers.get('x-od-upload') !== '1') {
          return jsonError('Forbidden', 403)
        }
        const user = await getSessionUserFromRequest(request)
        if (!user) return jsonError('Not signed in', 401)

        const url = new URL(request.url)
        const dir = url.searchParams.get('dir') ?? ''
        const relativePath = url.searchParams.get('path')
        if (!relativePath) return jsonError('Missing path', 400)
        if (!request.body) return jsonError('Missing body', 400)

        try {
          const saved = await saveUpload(
            dir,
            relativePath,
            Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>),
          )
          return Response.json(saved, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
