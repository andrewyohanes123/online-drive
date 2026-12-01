const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    UNITS.length - 1,
  )
  const value = bytes / 1024 ** i
  return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${UNITS[i]}`
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function formatDate(ms: number): string {
  return dateFmt.format(new Date(ms))
}

/** Coarse human ETA: "a few seconds", "about 35 s", "about 4 min", "about 2 h". */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return ''
  if (seconds < 5) return 'a few seconds'
  if (seconds < 60) return `about ${Math.round(seconds)} s`
  if (seconds < 3600) return `about ${Math.round(seconds / 60)} min`
  return `about ${(seconds / 3600).toFixed(1).replace(/\.0$/, '')} h`
}

/** Last path segment, or "My Drive" for the root. */
export function folderLabel(path: string): string {
  return path ? (path.split('/').pop() ?? path) : 'My Drive'
}

/** `/api/preview/<encoded path>` */
export function previewUrl(path: string): string {
  return `/api/preview/${path.split('/').map(encodeURIComponent).join('/')}`
}

export function parentOf(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? '' : path.slice(0, i)
}
