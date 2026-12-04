/**
 * Drag & drop of drive entries (native HTML5 DnD, desktop browsers).
 *
 * `dataTransfer` contents can't be read until `drop`, so the entries being dragged are also
 * kept in a module store: drop targets anywhere in the app (listing, sidebar tree,
 * breadcrumbs, trash) use it to decide whether they accept the drop.
 */
import { useEffect, useRef } from 'react'
import { useClipboard } from './clipboard'
import { parentOf } from './format'
import { createStore } from './store'
import type { DriveEntry } from './types'

export const DRAG_MIME = 'application/x-online-drive'

export type DropMode = 'move' | 'copy'

export interface DragState {
  entries: Array<DriveEntry>
  paths: Array<string>
}

const store = createStore<DragState | null>(null)
/** drag started but not yet published (see startDrag) */
let pending: DragState | null = null

export const useDragState = store.use
export const getDrag = store.get

export function startDrag(event: React.DragEvent, entries: Array<DriveEntry>) {
  const state: DragState = { entries, paths: entries.map((e) => e.path) }
  pending = state
  const dt = event.dataTransfer
  dt.effectAllowed = 'copyMove'
  dt.setData(DRAG_MIME, JSON.stringify(state.paths))
  dt.setData('text/plain', entries.map((e) => e.name).join('\n'))

  const ghost = document.createElement('div')
  ghost.className = 'drag-ghost'
  ghost.textContent =
    entries.length === 1 ? entries[0].name : `${entries.length} items`
  document.body.append(ghost)
  dt.setDragImage(ghost, 14, 14)
  setTimeout(() => ghost.remove(), 0)

  // Publish after dragstart has finished: re-rendering the page synchronously inside
  // dragstart can make Chrome cancel the drag.
  setTimeout(() => {
    if (pending === state) store.set(state)
  }, 0)
}

export function endDrag() {
  pending = null
  store.set(null)
}

/** True when the event carries entries dragged inside this app (not files from the OS). */
export function isEntryDrag(event: React.DragEvent): boolean {
  return event.dataTransfer.types.includes(DRAG_MIME) && store.get() !== null
}

/** Shift (or Ctrl / Alt) while dragging copies; a plain drag moves. */
export function dropMode(event: React.DragEvent): DropMode {
  return event.shiftKey || event.ctrlKey || event.altKey ? 'copy' : 'move'
}

/** Whether `drag` may be dropped into folder `dest` with `mode`. */
export function canDrop(drag: DragState, dest: string, mode: DropMode) {
  // broken links can only be renamed / deleted
  if (drag.entries.some((e) => e.broken)) return false
  // a folder can't go into itself or one of its descendants
  if (drag.paths.some((p) => dest === p || dest.startsWith(`${p}/`))) {
    return false
  }
  // moving into the folder they're already in does nothing
  if (mode === 'move' && drag.paths.every((p) => parentOf(p) === dest)) {
    return false
  }
  return true
}

/**
 * Event delegation for a container of folder drop targets (elements with
 * `data-drop-path`). The hovered target gets `data-drop-over="move|copy"`, set directly on
 * the element so nothing re-renders while the pointer moves.
 */
export function useDropDelegate({
  onDrop,
  onHover,
}: {
  onDrop: (dest: string, mode: DropMode, drag: DragState) => void
  /** called with the hovered destination (null when leaving), e.g. to spring-open folders */
  onHover?: (dest: string | null) => void
}) {
  const overRef = useRef<HTMLElement | null>(null)
  const hoverRef = useRef(onHover)
  hoverRef.current = onHover

  const clear = () => {
    if (!overRef.current) return
    overRef.current.removeAttribute('data-drop-over')
    overRef.current = null
    hoverRef.current?.(null)
  }

  // the drag may end anywhere (Esc, dropped outside): drop any leftover highlight
  useEffect(
    () =>
      store.subscribe(() => {
        if (!store.get()) clear()
      }),
    [],
  )

  const resolve = (event: React.DragEvent) => {
    const drag = store.get()
    if (!drag || !event.dataTransfer.types.includes(DRAG_MIME)) return null
    const el = (event.target as Element).closest<HTMLElement>(
      '[data-drop-path]',
    )
    if (!el || !event.currentTarget.contains(el)) return null
    const dest = el.getAttribute('data-drop-path') ?? ''
    const mode = dropMode(event)
    if (!canDrop(drag, dest, mode)) return null
    return { el, dest, mode, drag }
  }

  return {
    onDragOver: (event: React.DragEvent) => {
      const hit = resolve(event)
      if (!hit) {
        clear()
        return // not preventing default = "can't drop here"
      }
      event.preventDefault()
      event.dataTransfer.dropEffect = hit.mode
      if (overRef.current !== hit.el) {
        clear()
        overRef.current = hit.el
        hoverRef.current?.(hit.dest)
      }
      hit.el.setAttribute('data-drop-over', hit.mode)
    },
    onDragLeave: (event: React.DragEvent) => {
      const over = overRef.current
      if (over && !over.contains(event.relatedTarget as Node | null)) clear()
    },
    onDrop: (event: React.DragEvent) => {
      const hit = resolve(event)
      clear()
      if (!hit) return
      event.preventDefault()
      endDrag() // the dragged rows may unmount before their dragend fires
      onDrop(hit.dest, hit.mode, hit.drag)
    },
  }
}

/**
 * Per-entry render marks shared by the list and grid views: `data-dragging` (part of the
 * current drag) and `data-cut` (cut to the clipboard, waiting for a paste).
 */
export function useEntryMarks() {
  const drag = useDragState()
  const clipboard = useClipboard()
  const dragging = new Set(drag?.paths)
  const cut = new Set(
    clipboard?.mode === 'cut' ? clipboard.entries.map((e) => e.path) : [],
  )
  return (path: string) => ({
    'data-dragging': dragging.has(path) || undefined,
    'data-cut': cut.has(path) || undefined,
  })
}
