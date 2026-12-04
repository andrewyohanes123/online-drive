import { useOs } from '@mantine/hooks'

/**
 * Keyboard shortcuts: the single list behind the help dialog (`?`) and the key hints shown
 * in menus. Keys use Mantine hotkey names; `mod` is ⌘ on macOS and Ctrl elsewhere.
 */
export const SHORTCUTS = {
  search: { keys: ['mod', 'K'], label: 'Search the drive', group: 'General' },
  help: { keys: ['?'], label: 'Show keyboard shortcuts', group: 'General' },
  parent: {
    keys: ['alt', '↑'],
    label: 'Go to parent folder',
    group: 'General',
  },
  newFolder: { keys: ['shift', 'N'], label: 'New folder', group: 'General' },
  upload: { keys: ['shift', 'U'], label: 'Upload files', group: 'General' },
  selectAll: { keys: ['mod', 'A'], label: 'Select all', group: 'Selection' },
  clear: {
    keys: ['Esc'],
    label: 'Clear selection / cancel cut',
    group: 'Selection',
  },
  open: { keys: ['Enter'], label: 'Open', group: 'Selection' },
  rename: { keys: ['F2'], label: 'Rename', group: 'Selection' },
  cut: { keys: ['mod', 'X'], label: 'Cut', group: 'Selection' },
  copy: { keys: ['mod', 'C'], label: 'Copy', group: 'Selection' },
  paste: {
    keys: ['mod', 'V'],
    label: 'Paste into this folder',
    group: 'Selection',
  },
  delete: { keys: ['Delete'], label: 'Delete', group: 'Selection' },
} as const satisfies Record<
  string,
  { keys: ReadonlyArray<string>; label: string; group: string }
>

export type ShortcutId = keyof typeof SHORTCUTS

/** Mouse gestures, listed in the help dialog next to the keys. */
export const MOUSE_GESTURES = [
  { gesture: 'Drag onto a folder', label: 'Move there' },
  { gesture: 'Shift + drag onto a folder', label: 'Copy there' },
  { gesture: 'Drag onto the trash', label: 'Delete (asks first)' },
  { gesture: 'Right-click', label: 'Context menu' },
] as const

const MAC_KEYS: Record<string, string> = { mod: '⌘', alt: '⌥', shift: '⇧' }
const PC_KEYS: Record<string, string> = {
  mod: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
}

/**
 * Shortcut labels for this platform: `keys(id)` → `['Ctrl', 'K']` / `['⌘', 'K']`,
 * `hint(id)` → `Ctrl+K` / `⌘K`. The OS is resolved after mount, so the server and the
 * first client render agree (PC labels).
 */
export function useKeyLabels() {
  const os = useOs()
  const mac = os === 'macos' || os === 'ios'
  const map = mac ? MAC_KEYS : PC_KEYS
  const keys = (id: ShortcutId): Array<string> =>
    // Mac keyboards have no forward-delete key: Finder's ⌘⌫ (also bound everywhere)
    mac && id === 'delete'
      ? ['⌘', '⌫']
      : SHORTCUTS[id].keys.map((k) => map[k] ?? k)
  return { keys, hint: (id: ShortcutId) => keys(id).join(mac ? '' : '+') }
}

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'password',
  'number',
  'url',
  'tel',
  'date',
  'datetime-local',
  'month',
  'time',
  'week',
])

/** Focus is somewhere the user types (shortcuts must leave those keys alone). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type)
}

/** Focus is inside a modal, menu or listbox, which handle their own keys. */
export function isInOverlay(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !!target.closest('[role="dialog"], [role="menu"], [role="listbox"]')
  )
}

/** Focus is on something Enter / Space already activates natively. */
export function isActivatable(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !!target.closest(
      'button, a[href], [role="button"], [role="menuitem"], [role="treeitem"], [role="tab"]',
    )
  )
}
