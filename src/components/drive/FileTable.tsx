import {
  Anchor,
  Checkbox,
  Group,
  Table,
  Text,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core'
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react'
import { EntryMenu } from './EntryMenu'
import { BrokenLinkInfo, FileIcon, LinkBadge } from './FileIcon'
import type { EntryActions, SortKey, SortState } from './EntryMenu'
import { AnchorLink } from '#/components/links'
import { endDrag, useEntryMarks } from '#/lib/dnd'
import { formatBytes, formatDate } from '#/lib/format'
import type { DriveEntry } from '#/lib/types'

/** AppShell header height: the column header sticks right below it. */
const STICKY_OFFSET = 60

export function FileTable({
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
  const allSelected =
    entries.length > 0 && entries.every((e) => selected.has(e.path))
  const someSelected = !allSelected && entries.some((e) => selected.has(e.path))

  const toggle = (path: string) => {
    const next = new Set(selected)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    onSelectedChange(next)
  }

  const header = (
    key: SortKey,
    label: string,
    props: { w?: number; visibleFrom?: 'sm' | 'md' } = {},
  ) => (
    <Table.Th
      {...props}
      aria-sort={
        sort.key === key
          ? sort.dir === 'asc'
            ? 'ascending'
            : 'descending'
          : undefined
      }
    >
      <UnstyledButton
        onClick={() =>
          onSortChange({
            key,
            dir: sort.key === key && sort.dir === 'asc' ? 'desc' : 'asc',
          })
        }
      >
        <Group gap={4} wrap="nowrap">
          <Text size="sm" fw={600}>
            {label}
          </Text>
          {sort.key === key &&
            (sort.dir === 'asc' ? (
              <IconChevronUp size={14} />
            ) : (
              <IconChevronDown size={14} />
            ))}
        </Group>
      </UnstyledButton>
    </Table.Th>
  )

  // No Table.ScrollContainer: its ScrollArea div broke the sticky header and did not clip to
  // the rounded corners. Narrow screens hide columns instead of scrolling sideways, and the
  // wrapper uses `overflow: clip` (clips corners without becoming a scroll container).
  return (
    <div className="drive-table-wrap">
      <Table
        verticalSpacing={6}
        highlightOnHover={false}
        stickyHeader
        stickyHeaderOffset={STICKY_OFFSET}
      >
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={44}>
              <Checkbox
                aria-label="Select all"
                checked={allSelected}
                indeterminate={someSelected}
                onChange={() =>
                  onSelectedChange(
                    allSelected
                      ? new Set()
                      : new Set(entries.map((e) => e.path)),
                  )
                }
              />
            </Table.Th>
            {header('name', 'Name')}
            {header('size', 'Size', { w: 110, visibleFrom: 'sm' })}
            {header('modified', 'Modified', { w: 190, visibleFrom: 'md' })}
            <Table.Th w={52}>
              <VisuallyHidden>Actions</VisuallyHidden>
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {entries.map((entry) => {
            const isSelected = selected.has(entry.path)
            return (
              <Table.Tr
                key={entry.path}
                className="drive-row"
                data-selected={isSelected || undefined}
                data-broken={entry.broken ? true : undefined}
                data-entry-path={entry.path}
                data-drop-path={
                  entry.type === 'folder' ? entry.path : undefined
                }
                {...marks(entry.path)}
                draggable
                onDragStart={(e) => onEntryDragStart(e, entry)}
                onDragEnd={endDrag}
                onDoubleClick={() => actions.open(entry)}
              >
                <Table.Td>
                  <Checkbox
                    aria-label={`Select ${entry.name}`}
                    checked={isSelected}
                    onChange={() => toggle(entry.path)}
                  />
                </Table.Td>
                <Table.Td maw={0} w="100%">
                  <Group gap="sm" wrap="nowrap">
                    <FileIcon entry={entry} />
                    {entry.broken ? (
                      <Text size="sm" c="dimmed" className="drive-name">
                        {entry.name}
                      </Text>
                    ) : entry.type === 'folder' ? (
                      <AnchorLink
                        to="/drive/$"
                        params={{ _splat: entry.path }}
                        c="var(--mantine-color-text)"
                        className="drive-name"
                        size="sm"
                        fw={500}
                        draggable={false}
                      >
                        {entry.name}
                      </AnchorLink>
                    ) : (
                      <Anchor
                        component="button"
                        type="button"
                        onClick={() => actions.open(entry)}
                        c="var(--mantine-color-text)"
                        className="drive-name"
                        size="sm"
                        ta="left"
                        draggable={false}
                      >
                        {entry.name}
                      </Anchor>
                    )}
                    {entry.broken ? (
                      <BrokenLinkInfo entry={entry} />
                    ) : (
                      entry.isLink && <LinkBadge />
                    )}
                  </Group>
                </Table.Td>
                <Table.Td visibleFrom="sm">
                  <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                    {entry.type === 'folder' || entry.broken
                      ? '—'
                      : formatBytes(entry.size)}
                  </Text>
                </Table.Td>
                <Table.Td visibleFrom="md">
                  <Text
                    size="sm"
                    c="dimmed"
                    style={{ whiteSpace: 'nowrap' }}
                    suppressHydrationWarning
                  >
                    {formatDate(entry.modifiedAt)}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <EntryMenu entry={entry} actions={actions} />
                </Table.Td>
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </div>
  )
}
