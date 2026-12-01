import { StorageError } from './storage.server'

export function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status })
}

export function errorResponse(err: unknown): Response {
  if (err instanceof StorageError) return jsonError(err.message, err.status)
  console.error(err)
  return jsonError('Internal server error', 500)
}

export function redirectTo(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  })
}

/** RFC 6266 / 5987 Content-Disposition with an ASCII fallback. */
export function contentDisposition(
  type: 'inline' | 'attachment',
  fileName: string,
): string {
  const fallback = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

/** Decodes the drive path that follows `prefix` in the request URL. */
export function pathAfter(request: Request, prefix: string): string {
  const { pathname } = new URL(request.url)
  if (!pathname.startsWith(prefix)) return ''
  return pathname
    .slice(prefix.length)
    .split('/')
    .map((s) => decodeURIComponent(s))
    .join('/')
}
