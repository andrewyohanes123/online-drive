import { createStore } from './store'
import type { DriveEntry } from './types'

/** In-app clipboard for Ctrl+X / Ctrl+C / Ctrl+V (and Cut / Copy / Paste in menus). */
export interface ClipboardState {
  mode: 'cut' | 'copy'
  entries: Array<DriveEntry>
}

const store = createStore<ClipboardState | null>(null)

export const useClipboard = store.use
export const getClipboard = store.get

export function setClipboard(mode: 'cut' | 'copy', entries: Array<DriveEntry>) {
  store.set(entries.length ? { mode, entries } : null)
}

export function clearClipboard() {
  store.set(null)
}

/**
 * Drops the clipboard when any of its entries were moved, renamed or deleted (directly or
 * via a parent folder): the stored paths no longer exist.
 */
export function forgetPaths(paths: Array<string>) {
  const clip = store.get()
  if (!clip) return
  const stale = clip.entries.some((e) =>
    paths.some((p) => e.path === p || e.path.startsWith(`${p}/`)),
  )
  if (stale) store.set(null)
}
