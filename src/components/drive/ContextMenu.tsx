import { Menu } from '@mantine/core'
import {
  IconArrowsMove,
  IconClipboard,
  IconCopy,
  IconCut,
  IconFileUpload,
  IconFolderPlus,
  IconFolderUp,
  IconSelectAll,
  IconTrash,
} from '@tabler/icons-react'
import { EntryMenuItems } from './EntryMenu'
import type { EntryActions } from './EntryMenu'
import { KeyHint } from '#/components/ShortcutsDialog'
import type { DriveEntry } from '#/lib/types'

/** What was right-clicked: blank space in the folder, or one or more entries. */
export type ContextTarget =
  { kind: 'blank' } | { kind: 'entries'; entries: Array<DriveEntry> }

export interface SelectionActions {
  cut: (entries: Array<DriveEntry>) => void
  copy: (entries: Array<DriveEntry>) => void
  move: (entries: Array<DriveEntry>) => void
  remove: (entries: Array<DriveEntry>) => void
}

export interface FolderActions {
  newFolder: () => void
  uploadFiles: () => void
  uploadFolder: () => void
  paste: () => void
  /** "Paste 3 items"; null = nothing to paste */
  pasteLabel: string | null
  selectAll: (() => void) | null
}

/**
 * Right-click menu for the drive listing. `children` is the surface it listens on; its own
 * `onContextMenu` runs first and decides the `target` (see DriveView).
 */
export function DriveContextMenu({
  target,
  children,
  entryActions,
  selectionActions,
  folderActions,
}: {
  target: ContextTarget
  children: React.ReactElement
  entryActions: EntryActions
  selectionActions: SelectionActions
  folderActions: FolderActions
}) {
  return (
    <Menu position="bottom-start" offset={2} shadow="md" width={240}>
      <Menu.ContextMenu>{children}</Menu.ContextMenu>
      <Menu.Dropdown>
        {target.kind === 'blank' ? (
          <FolderItems actions={folderActions} />
        ) : target.entries.length === 1 ? (
          <EntryMenuItems entry={target.entries[0]} actions={entryActions} />
        ) : (
          <SelectionItems entries={target.entries} actions={selectionActions} />
        )}
      </Menu.Dropdown>
    </Menu>
  )
}

function SelectionItems({
  entries,
  actions,
}: {
  entries: Array<DriveEntry>
  actions: SelectionActions
}) {
  // broken links can only be deleted
  const transferable = !entries.some((e) => e.broken)
  return (
    <>
      <Menu.Label>{entries.length} items selected</Menu.Label>
      {transferable && (
        <>
          <Menu.Item
            leftSection={<IconCut size={16} />}
            rightSection={<KeyHint id="cut" />}
            onClick={() => actions.cut(entries)}
          >
            Cut
          </Menu.Item>
          <Menu.Item
            leftSection={<IconCopy size={16} />}
            rightSection={<KeyHint id="copy" />}
            onClick={() => actions.copy(entries)}
          >
            Copy
          </Menu.Item>
          <Menu.Item
            leftSection={<IconArrowsMove size={16} />}
            onClick={() => actions.move(entries)}
          >
            Move to…
          </Menu.Item>
          <Menu.Divider />
        </>
      )}
      <Menu.Item
        color="red"
        leftSection={<IconTrash size={16} />}
        rightSection={<KeyHint id="delete" />}
        onClick={() => actions.remove(entries)}
      >
        Delete {entries.length} items
      </Menu.Item>
    </>
  )
}

function FolderItems({ actions }: { actions: FolderActions }) {
  return (
    <>
      <Menu.Item
        leftSection={<IconFolderPlus size={16} />}
        rightSection={<KeyHint id="newFolder" />}
        onClick={actions.newFolder}
      >
        New folder
      </Menu.Item>
      <Menu.Item
        leftSection={<IconFileUpload size={16} />}
        rightSection={<KeyHint id="upload" />}
        onClick={actions.uploadFiles}
      >
        Upload files
      </Menu.Item>
      <Menu.Item
        leftSection={<IconFolderUp size={16} />}
        onClick={actions.uploadFolder}
      >
        Upload folder
      </Menu.Item>
      <Menu.Divider />
      <Menu.Item
        leftSection={<IconClipboard size={16} />}
        rightSection={<KeyHint id="paste" />}
        disabled={!actions.pasteLabel}
        onClick={actions.paste}
      >
        {actions.pasteLabel ?? 'Paste'}
      </Menu.Item>
      <Menu.Item
        leftSection={<IconSelectAll size={16} />}
        rightSection={<KeyHint id="selectAll" />}
        disabled={!actions.selectAll}
        onClick={() => actions.selectAll?.()}
      >
        Select all
      </Menu.Item>
    </>
  )
}
