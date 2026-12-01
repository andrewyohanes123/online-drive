import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import { createFileRoute } from '@tanstack/react-router'
import { previewKind } from '#/lib/file-types'
import { getSessionUserFromRequest } from '#/server/auth.server'
import {
  contentDisposition,
  errorResponse,
  jsonError,
  pathAfter,
} from '#/server/http.server'
import { mimeFor, resolveFile } from '#/server/storage.server'

// Anything rendered as a document from this endpoint runs with no script/network ability.
const SANDBOX_CSP =
  "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox"

/**
 * GET /api/preview/<path> — inline streaming for the preview modal (session required).
 * Supports single byte ranges so video/audio can seek.
 */
export const Route = createFileRoute('/api/preview/$')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getSessionUserFromRequest(request)
        if (!user) return jsonError('Not signed in', 401)

        try {
          const file = await resolveFile(pathAfter(request, '/api/preview/'))
          const mime = mimeFor(file.name)
          const kind = previewKind(file.name, mime)
          if (kind === 'none')
            return jsonError('No preview for this file type', 415)

          const headers = new Headers({
            'Content-Type':
              kind === 'text'
                ? 'text/plain; charset=utf-8'
                : (mime ?? 'application/octet-stream'),
            'Content-Disposition': contentDisposition('inline', file.name),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
            'Last-Modified': file.stat.mtime.toUTCString(),
          })
          // Chrome refuses to render PDFs inside a sandboxed document
          if (kind !== 'pdf')
            headers.set('Content-Security-Policy', SANDBOX_CSP)

          // Images double as grid thumbnails: let the browser keep them but revalidate every
          // time (still auth-checked above); an unchanged file costs a 304, not a re-download.
          if (kind === 'image') {
            const etag = `W/"${file.stat.size.toString(36)}-${Math.floor(file.stat.mtimeMs).toString(36)}"`
            headers.set('ETag', etag)
            headers.set('Cache-Control', 'private, no-cache')
            const inm = request.headers.get('if-none-match')
            if (inm && inm.split(',').some((t) => t.trim() === etag)) {
              return new Response(null, { status: 304, headers })
            }
          }

          const size = file.stat.size
          const range = parseRange(request.headers.get('range'), size)
          if (range === 'invalid') {
            headers.set('Content-Range', `bytes */${size}`)
            return new Response(null, { status: 416, headers })
          }

          const start = range ? range.start : 0
          const end = range ? range.end : size - 1
          headers.set(
            'Content-Length',
            String(size === 0 ? 0 : end - start + 1),
          )
          if (range)
            headers.set('Content-Range', `bytes ${start}-${end}/${size}`)

          const body =
            size === 0
              ? null
              : (Readable.toWeb(
                  createReadStream(file.abs, { start, end }),
                ) as ReadableStream<Uint8Array>)
          return new Response(body, { status: range ? 206 : 200, headers })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})

function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | 'invalid' | null {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m) return null // multi-range or malformed: fall back to full body
  const [, s, e] = m
  let start: number
  let end: number
  if (s === '' && e === '') return 'invalid'
  if (s === '') {
    // suffix range: last N bytes
    const n = Number(e)
    if (n === 0) return 'invalid'
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(s)
    end = e === '' ? size - 1 : Math.min(Number(e), size - 1)
  }
  if (start >= size || start > end) return 'invalid'
  return { start, end }
}
