import { Group, Text, Tooltip } from '@mantine/core'
import {
  IconFile,
  IconFileCode,
  IconFileSpreadsheet,
  IconFileText,
  IconFileTypePdf,
  IconFileWord,
  IconFileZip,
  IconFolderFilled,
  IconLink,
  IconLinkOff,
  IconMovie,
  IconMusic,
  IconPhoto,
  IconPresentation,
} from '@tabler/icons-react'
import { extensionOf, previewKind } from '#/lib/file-types'
import type { BrokenReason, DriveEntry } from '#/lib/types'

/** Marks entries that are symbolic links (content lives wherever the link points). */
export function LinkBadge({ size = 14 }: { size?: number }) {
  return (
    <Tooltip label="Symbolic link" withinPortal>
      <IconLink
        size={size}
        role="img"
        aria-label="Symbolic link"
        className="link-badge"
      />
    </Tooltip>
  )
}

const BROKEN_REASON: Record<BrokenReason, string> = {
  missing: "its target doesn't exist on the server",
  denied: "the server isn't allowed to read its target",
  loop: 'it points back to itself (symlink loop)',
  error: "its target can't be read by the server",
}

/** Explanation for a link the server can't follow (admins also get the target path). */
export function brokenLinkMessage(
  entry: Pick<DriveEntry, 'broken' | 'linkTarget'>,
): string {
  const why = BROKEN_REASON[entry.broken ?? 'error']
  const target = entry.linkTarget ? ` It points to ${entry.linkTarget}.` : ''
  return (
    `This link is unavailable: ${why}.${target} ` +
    'If the drive runs in Docker, the target must also be mounted into the container.'
  )
}

/** "Link target unavailable" marker with an explanatory tooltip. */
export function BrokenLinkInfo({
  entry,
  label = 'Link target unavailable',
}: {
  entry: Pick<DriveEntry, 'broken' | 'linkTarget'>
  /** visible text next to the icon (the full explanation is in the tooltip) */
  label?: string
}) {
  return (
    <Tooltip
      label={brokenLinkMessage(entry)}
      multiline
      w={300}
      withinPortal
      events={{ hover: true, focus: true, touch: true }}
    >
      <Group
        gap={4}
        wrap="nowrap"
        tabIndex={0}
        className="broken-link-info"
        aria-label={brokenLinkMessage(entry)}
      >
        <IconLinkOff size={14} aria-hidden />
        <Text size="xs" span className="drive-name">
          {label}
        </Text>
      </Group>
    </Tooltip>
  )
}

const ARCHIVES = new Set([
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'xz',
  'zst',
])
const SHEETS = new Set(['xls', 'xlsx', 'ods', 'csv', 'tsv'])
const DOCS = new Set(['doc', 'docx', 'odt', 'rtf'])
const SLIDES = new Set(['ppt', 'pptx', 'odp', 'key'])
const PLAIN = new Set(['txt', 'md', 'markdown', 'log'])

export function FileIcon({
  entry,
  size = 20,
}: {
  entry: Pick<DriveEntry, 'type' | 'name' | 'mime'> &
    Partial<Pick<DriveEntry, 'broken'>>
  size?: number
}) {
  if (entry.broken) {
    return <IconLinkOff size={size} color="var(--mantine-color-orange-6)" />
  }
  if (entry.type === 'folder') {
    return (
      <IconFolderFilled size={size} color="var(--mantine-color-yellow-5)" />
    )
  }
  const ext = extensionOf(entry.name)
  if (ARCHIVES.has(ext))
    return <IconFileZip size={size} color="var(--mantine-color-orange-6)" />
  if (SHEETS.has(ext))
    return (
      <IconFileSpreadsheet size={size} color="var(--mantine-color-green-7)" />
    )
  if (DOCS.has(ext))
    return <IconFileWord size={size} color="var(--mantine-color-blue-7)" />
  if (SLIDES.has(ext))
    return (
      <IconPresentation size={size} color="var(--mantine-color-orange-7)" />
    )
  switch (previewKind(entry.name, entry.mime)) {
    case 'image':
      return <IconPhoto size={size} color="var(--mantine-color-grape-6)" />
    case 'video':
      return <IconMovie size={size} color="var(--mantine-color-red-6)" />
    case 'audio':
      return <IconMusic size={size} color="var(--mantine-color-pink-6)" />
    case 'pdf':
      return <IconFileTypePdf size={size} color="var(--mantine-color-red-7)" />
    case 'text':
      return PLAIN.has(ext) ? (
        <IconFileText size={size} color="var(--mantine-color-gray-6)" />
      ) : (
        <IconFileCode size={size} color="var(--mantine-color-cyan-7)" />
      )
    default:
      return <IconFile size={size} color="var(--mantine-color-gray-6)" />
  }
}
