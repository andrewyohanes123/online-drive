import {
  Button,
  Checkbox,
  Group,
  Menu,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconFolderFilled,
  IconSelector,
} from '@tabler/icons-react'
import { useState } from 'react'
import { EntryMenu } from './EntryMenu'
import { BrokenLinkInfo, FileIcon, LinkBadge } from './FileIcon'
import type { EntryActions, SortKey, SortState } from './EntryMenu'
import { AnchorLink } from '#/components/links'
import { endDrag, useEntryMarks } from '#/lib/dnd'
import { previewKind } from '#/lib/file-types'
import { formatBytes, previewUrl } from '#/lib/format'
import type { DriveEntry } from '#/lib/types'

/** Larger images fall back to an icon instead of downloading them as a thumbnail. */
const MAX_THUMBNAIL_BYTES = 20 * 1024 * 1024
const COLS = { base: 2, xs: 3, sm: 3, md: 4, lg: 5, xl: 6 }

const SORT_LABELS: Record<SortKey, string> = {
  name: 'Name',
  size: 'Size',
  modified: 'Modified',
}

export function FileGrid({
  entries,
  selected,
  onSelectedChange,
  sort,
  onSortChange,
  actions,
  onEntryDragStart,
}: {
  entries: Array<DriveEntry>
  selected: Set<string>
  onSelectedChange: (next: Set<string>) => void
  sort: SortState
  onSortChange: (s: SortState) => void
  actions: EntryActions
  onEntryDragStart: (event: React.DragEvent, entry: DriveEntry) => void
}) {
  const marks = useEntryMarks()
  const folders = entries.filter((e) => e.type === 'folder')
  const files = entries.filter((e) => e.type === 'file')
  const selectionMode = selected.size > 0
  const allSelected =
    entries.length > 0 && entries.every((e) => selected.has(e.path))
  const someSelected = !allSelected && entries.some((e) => selected.has(e.path))

  const toggle = (path: string) => {
    const next = new Set(selected)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    onSelectedChange(next)
  }

  const cardProps = (entry: DriveEntry) => ({
    entry,
    actions,
    selected: selected.has(entry.path),
    selectionMode,
    onToggle: () => toggle(entry.path),
    dragProps: {
      ...marks(entry.path),
      'data-entry-path': entry.path,
      draggable: true,
      onDragStart: (e: React.DragEvent) => onEntryDragStart(e, entry),
      onDragEnd: endDrag,
    },
  })

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Checkbox
          label="Select all"
          size="xs"
          checked={allSelected}
          indeterminate={someSelected}
          onChange={() =>
            onSelectedChange(
              allSelected ? new Set() : new Set(entries.map((e) => e.path)),
            )
          }
        />
        <SortMenu sort={sort} onSortChange={onSortChange} />
      </Group>

      {folders.length > 0 && (
        <section aria-label="Folders">
          <Text size="sm" fw={600} c="dimmed" mb="xs">
            Folders
          </Text>
          <SimpleGrid cols={COLS} spacing="sm" verticalSpacing="sm">
            {folders.map((f) => (
              <FolderCard key={f.path} {...cardProps(f)} />
            ))}
          </SimpleGrid>
        </section>
      )}

      {files.length > 0 && (
        <section aria-label="Files">
          <Text size="sm" fw={600} c="dimmed" mb="xs">
            Files
          </Text>
          <SimpleGrid cols={COLS} spacing="sm" verticalSpacing="sm">
            {files.map((f) => (
              <FileCard key={f.path} {...cardProps(f)} />
            ))}
          </SimpleGrid>
        </section>
      )}
    </Stack>
  )
}

interface CardProps {
  entry: DriveEntry
  actions: EntryActions
  selected: boolean
  selectionMode: boolean
  onToggle: () => void
  /** drag source attributes + handlers (and render marks) for the card element */
  dragProps: React.HTMLAttributes<HTMLDivElement> &
    Record<`data-${string}`, unknown>
}

function FolderCard({
  entry,
  actions,
  selected,
  selectionMode,
  onToggle,
  dragProps,
}: CardProps) {
  return (
    <div
      {...dragProps}
      className="drive-card drive-card--folder"
      data-selected={selected || undefined}
      data-selection-mode={selectionMode || undefined}
      data-drop-path={entry.path}
    >
      <span className="drive-card-slot">
        <IconFolderFilled size={22} color="var(--mantine-color-yellow-5)" />
        <Checkbox
          className="drive-card-check"
          size="sm"
          aria-label={`Select ${entry.name}`}
          checked={selected}
          onChange={onToggle}
        />
      </span>
      <AnchorLink
        to="/drive/$"
        params={{ _splat: entry.path }}
        className="drive-card-link"
        underline="never"
        c="var(--mantine-color-text)"
        draggable={false}
      >
        <Text size="sm" fw={500} className="drive-name" title={entry.name}>
          {entry.name}
        </Text>
        {entry.isLink && <LinkBadge size={12} />}
      </AnchorLink>
      <EntryMenu entry={entry} actions={actions} />
    </div>
  )
}

function FileCard({
  entry,
  actions,
  selected,
  selectionMode,
  onToggle,
  dragProps,
}: CardProps) {
  return (
    <div
      {...dragProps}
      className="drive-card drive-card--file"
      data-selected={selected || undefined}
      data-selection-mode={selectionMode || undefined}
      data-broken={entry.broken ? true : undefined}
    >
      {entry.broken ? (
        // nothing to open: the link's target isn't reachable from the server
        <div className="drive-card-thumb">
          <FileIcon entry={entry} size={44} />
        </div>
      ) : (
        <UnstyledButton
          className="drive-card-thumb"
          onClick={() => actions.open(entry)}
          aria-label={`Preview ${entry.name}`}
        >
          <Thumbnail entry={entry} />
        </UnstyledButton>
      )}
      <Checkbox
        className="drive-card-check drive-card-check--overlay"
        size="sm"
        aria-label={`Select ${entry.name}`}
        checked={selected}
        onChange={onToggle}
      />
      <Group gap={8} wrap="nowrap" className="drive-card-footer">
        <FileIcon entry={entry} size={18} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text size="sm" fw={500} className="drive-name" title={entry.name}>
            {entry.name}
          </Text>
          {entry.broken ? (
            <BrokenLinkInfo entry={entry} label="Unavailable" />
          ) : (
            <Group gap={4} wrap="nowrap">
              <Text size="xs" c="dimmed">
                {formatBytes(entry.size)}
              </Text>
              {entry.isLink && <LinkBadge size={12} />}
            </Group>
          )}
        </div>
        <EntryMenu entry={entry} actions={actions} />
      </Group>
    </div>
  )
}

function Thumbnail({ entry }: { entry: DriveEntry }) {
  const [failed, setFailed] = useState(false)
  const isImage =
    previewKind(entry.name, entry.mime) === 'image' &&
    entry.size <= MAX_THUMBNAIL_BYTES
  if (isImage && !failed) {
    return (
      <img
        src={previewUrl(entry.path)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
      />
    )
  }
  return <FileIcon entry={entry} size={48} />
}

function SortMenu({
  sort,
  onSortChange,
}: {
  sort: SortState
  onSortChange: (s: SortState) => void
}) {
  return (
    <Menu position="bottom-end" shadow="md" width={180}>
      <Menu.Target>
        <Button
          variant="subtle"
          color="gray"
          size="xs"
          rightSection={<IconSelector size={14} />}
          leftSection={
            sort.dir === 'asc' ? (
              <IconArrowUp size={14} />
            ) : (
              <IconArrowDown size={14} />
            )
          }
          aria-label={`Sort by ${SORT_LABELS[sort.key]}, ${sort.dir === 'asc' ? 'ascending' : 'descending'}`}
        >
          {SORT_LABELS[sort.key]}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Sort by</Menu.Label>
        {(Object.keys(SORT_LABELS) as Array<SortKey>).map((key) => (
          <Menu.Item
            key={key}
            leftSection={
              sort.key === key ? (
                <IconCheck size={14} />
              ) : (
                <span style={{ width: 14 }} />
              )
            }
            onClick={() => onSortChange({ ...sort, key })}
          >
            {SORT_LABELS[key]}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Label>Order</Menu.Label>
        {(['asc', 'desc'] as const).map((dir) => (
          <Menu.Item
            key={dir}
            leftSection={
              sort.dir === dir ? (
                <IconCheck size={14} />
              ) : (
                <span style={{ width: 14 }} />
              )
            }
            onClick={() => onSortChange({ ...sort, dir })}
          >
            {dir === 'asc' ? 'Ascending' : 'Descending'}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}
