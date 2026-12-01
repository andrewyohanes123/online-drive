import { Tooltip } from '@mantine/core'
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
  IconMovie,
  IconMusic,
  IconPhoto,
  IconPresentation,
} from '@tabler/icons-react'
import { extensionOf, previewKind } from '#/lib/file-types'
import type { DriveEntry } from '#/lib/types'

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
  entry: Pick<DriveEntry, 'type' | 'name' | 'mime'>
  size?: number
}) {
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
