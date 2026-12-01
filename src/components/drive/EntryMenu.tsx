import { ActionIcon, Menu } from '@mantine/core'
import type { ActionIconProps } from '@mantine/core'
import {
  IconArrowsMove,
  IconDotsVertical,
  IconDownload,
  IconEye,
  IconLink,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react'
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
  const broken = !!entry.broken
  // a broken link can't be opened/downloaded/moved meaningfully: only rename or remove it
  const isFile = entry.type === 'file' && !broken
  return (
    <Menu position="bottom-end" withinPortal shadow="md" width={220}>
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
        {isFile && (
          <>
            <Menu.Item
              leftSection={<IconEye size={16} />}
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
            <Menu.Divider />
          </>
        )}
        <Menu.Item
          leftSection={<IconPencil size={16} />}
          onClick={() => actions.rename(entry)}
        >
          Rename
        </Menu.Item>
        {!broken && (
          <Menu.Item
            leftSection={<IconArrowsMove size={16} />}
            onClick={() => actions.move(entry)}
          >
            Move
          </Menu.Item>
        )}
        <Menu.Item
          color="red"
          leftSection={<IconTrash size={16} />}
          onClick={() => actions.remove(entry)}
        >
          Delete
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}
