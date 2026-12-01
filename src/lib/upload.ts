/**
 * Client-side upload queue. Each file is streamed with a raw XHR PUT (progress events,
 * cancellable) to /api/upload; at most CONCURRENCY uploads run at once.
 */

export type UploadStatus =
  'queued' | 'uploading' | 'done' | 'error' | 'canceled'

export interface UploadItem {
  id: string
  /** destination folder (drive-relative) */
  dir: string
  /** path below `dir`, keeps the structure of dropped folders */
  relativePath: string
  name: string
  /** browser-reported MIME type (for the row icon) */
  mime: string | null
  size: number
  loaded: number
  status: UploadStatus
  error?: string
  /** where the server actually stored the file (may differ on name conflicts) */
  savedPath?: string
  savedName?: string
}

export const isActive = (it: UploadItem) =>
  it.status === 'queued' || it.status === 'uploading'

const CONCURRENCY = 3

type Listener = () => void

let items: Array<UploadItem> = []
/** Stable empty snapshot for SSR (useSyncExternalStore requires a cached value). */
const EMPTY: Array<UploadItem> = []
/** File handles are kept until an item is done or cleared, so failures can be retried. */
const files = new Map<string, File>()
const xhrs = new Map<string, XMLHttpRequest>()
const listeners = new Set<Listener>()
const completeListeners = new Set<Listener>()
let emitScheduled = false
let counter = 0

function emit() {
  if (emitScheduled) return
  emitScheduled = true
  // batch bursts of progress events into one render per frame
  requestAnimationFrame(() => {
    emitScheduled = false
    for (const l of listeners) l()
  })
}

function update(id: string, patch: Partial<UploadItem>) {
  items = items.map((it) => (it.id === id ? { ...it, ...patch } : it))
  emit()
}

/** Turns File objects from the dropzone / pickers into a clean relative path. */
export function relativePathOf(file: File): string {
  const f = file as File & { path?: string; relativePath?: string }
  const raw = f.webkitRelativePath || f.relativePath || f.path || file.name
  const clean = raw.replace(/^(\.\/|\/)+/, '')
  return clean || file.name
}

export const uploads = {
  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  getSnapshot: () => items,
  getServerSnapshot: () => EMPTY,

  /** Called (debounced by the caller) whenever a file finishes uploading. */
  onComplete(listener: Listener) {
    completeListeners.add(listener)
    return () => completeListeners.delete(listener)
  },

  enqueue(dir: string, picked: Array<File>) {
    const added: Array<UploadItem> = picked.map((file) => {
      const id = `u${Date.now().toString(36)}${(counter++).toString(36)}`
      files.set(id, file)
      return {
        id,
        dir,
        relativePath: relativePathOf(file),
        name: file.name,
        mime: file.type || null,
        size: file.size,
        loaded: 0,
        status: 'queued',
      }
    })
    items = [...items, ...added]
    emit()
    pump()
  },

  cancel(id: string) {
    const xhr = xhrs.get(id)
    if (xhr) xhr.abort()
    else update(id, { status: 'canceled' })
  },

  cancelAll() {
    for (const it of items) if (isActive(it)) uploads.cancel(it.id)
  },

  retry(id: string) {
    const it = items.find((i) => i.id === id)
    if (!it || !files.has(id)) return
    if (it.status !== 'error' && it.status !== 'canceled') return
    update(id, { status: 'queued', loaded: 0, error: undefined })
    pump()
  },

  retryFailed() {
    for (const it of items) {
      if (it.status === 'error' || it.status === 'canceled')
        uploads.retry(it.id)
    }
  },

  /** Removes everything that is no longer running (and frees the retained File objects). */
  clearFinished() {
    items = items.filter((it) => {
      if (isActive(it)) return true
      files.delete(it.id)
      return false
    })
    emit()
  },
}

function pump() {
  const running = items.filter((it) => it.status === 'uploading').length
  const free = CONCURRENCY - running
  if (free <= 0) return
  for (const it of items.filter((i) => i.status === 'queued').slice(0, free)) {
    start(it)
  }
}

function start(item: UploadItem) {
  const file = files.get(item.id)
  if (!file) return
  const xhr = new XMLHttpRequest()
  xhrs.set(item.id, xhr)
  items = items.map((it) =>
    it.id === item.id ? { ...it, status: 'uploading', loaded: 0 } : it,
  )
  emit()

  const finish = (patch: Partial<UploadItem>) => {
    xhrs.delete(item.id)
    if (patch.status === 'done') files.delete(item.id)
    update(item.id, patch)
    if (patch.status === 'done') for (const l of completeListeners) l()
    pump()
  }

  const qs = new URLSearchParams({ dir: item.dir, path: item.relativePath })
  xhr.open('PUT', `/api/upload?${qs.toString()}`)
  xhr.setRequestHeader('x-od-upload', '1')
  xhr.setRequestHeader('Content-Type', 'application/octet-stream')
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) update(item.id, { loaded: e.loaded })
  }
  xhr.onload = () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      let saved: { path?: string; name?: string } = {}
      try {
        saved = JSON.parse(xhr.responseText) as typeof saved
      } catch {
        // keep defaults
      }
      finish({
        status: 'done',
        loaded: item.size,
        savedPath: saved.path,
        savedName: saved.name,
      })
    } else {
      let error = `Upload failed (${xhr.status})`
      try {
        error =
          (JSON.parse(xhr.responseText) as { error?: string }).error ?? error
      } catch {
        // non-JSON body
      }
      finish({ status: 'error', error })
    }
  }
  xhr.onerror = () => finish({ status: 'error', error: 'Network error' })
  xhr.onabort = () => finish({ status: 'canceled', loaded: 0 })
  xhr.send(file)
}
