import { ActionIcon, Menu } from '@mantine/core'
import type { ActionIconProps } from '@mantine/core'
import {
  IconArrowsMove,
  IconCopy,
  IconCut,
  IconDotsVertical,
  IconDownload,
  IconEye,
  IconFolderOpen,
  IconLink,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react'
import { KeyHint } from '#/components/ShortcutsDialog'
import type { DriveEntry } from '#/lib/types'

export type SortKey = 'name' | 'size' | 'modified'
export interface SortState {
  key: SortKey
  dir: 'asc' | 'desc'
}

export interface EntryActions {
  open: (entry: DriveEntry) => void
  download: (entry: DriveEntry) => void
  share: (entry: DriveEntry) => void
  rename: (entry: DriveEntry) => void
  move: (entry: DriveEntry) => void
  cut: (entry: DriveEntry) => void
  copy: (entry: DriveEntry) => void
  remove: (entry: DriveEntry) => void
}

/** The ⋮ menu shared by the list and grid views. */
export function EntryMenu({
  entry,
  actions,
  variant = 'subtle',
}: {
  entry: DriveEntry
  actions: EntryActions
  variant?: ActionIconProps['variant']
}) {
  return (
    <Menu position="bottom-end" withinPortal shadow="md" width={230}>
      <Menu.Target>
        <ActionIcon
          variant={variant}
          color="gray"
          aria-label={`Actions for ${entry.name}`}
        >
          <IconDotsVertical size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <EntryMenuItems entry={entry} actions={actions} />
      </Menu.Dropdown>
    </Menu>
  )
}

/** Menu items for one entry: used by the ⋮ menu and the right-click menu. */
export function EntryMenuItems({
  entry,
  actions,
}: {
  entry: DriveEntry
  actions: EntryActions
}) {
  const broken = !!entry.broken
  // a broken link can't be opened/downloaded/moved/copied: only rename or remove it
  const isFile = entry.type === 'file' && !broken
  const isFolder = entry.type === 'folder'
  return (
    <>
      {isFolder && (
        <Menu.Item
          leftSection={<IconFolderOpen size={16} />}
          rightSection={<KeyHint id="open" />}
          onClick={() => actions.open(entry)}
        >
          Open
        </Menu.Item>
      )}
      {isFile && (
        <>
          <Menu.Item
            leftSection={<IconEye size={16} />}
            rightSection={<KeyHint id="open" />}
            onClick={() => actions.open(entry)}
          >
            Preview
          </Menu.Item>
          <Menu.Item
            leftSection={<IconDownload size={16} />}
            onClick={() => actions.download(entry)}
          >
            Download
          </Menu.Item>
          <Menu.Item
            leftSection={<IconLink size={16} />}
            onClick={() => actions.share(entry)}
          >
            Get one-time link
          </Menu.Item>
        </>
      )}
      {!broken && (
        <>
          <Menu.Divider />
          <Menu.Item
            leftSection={<IconCut size={16} />}
            rightSection={<KeyHint id="cut" />}
            onClick={() => actions.cut(entry)}
          >
            Cut
          </Menu.Item>
          <Menu.Item
            leftSection={<IconCopy size={16} />}
            rightSection={<KeyHint id="copy" />}
            onClick={() => actions.copy(entry)}
          >
            Copy
          </Menu.Item>
          <Menu.Divider />
        </>
      )}
      <Menu.Item
        leftSection={<IconPencil size={16} />}
        rightSection={<KeyHint id="rename" />}
        onClick={() => actions.rename(entry)}
      >
        Rename
      </Menu.Item>
      {!broken && (
        <Menu.Item
          leftSection={<IconArrowsMove size={16} />}
          onClick={() => actions.move(entry)}
        >
          Move to…
        </Menu.Item>
      )}
      <Menu.Item
        color="red"
        leftSection={<IconTrash size={16} />}
        rightSection={<KeyHint id="delete" />}
        onClick={() => actions.remove(entry)}
      >
        Delete
      </Menu.Item>
    </>
  )
}
