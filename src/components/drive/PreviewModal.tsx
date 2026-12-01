import {
  ActionIcon,
  Box,
  Button,
  Center,
  Code,
  Group,
  Image,
  Loader,
  Modal,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useHotkeys, useMediaQuery } from '@mantine/hooks'
import {
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconLink,
} from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { FileIcon } from './FileIcon'
import { downloadFile, shareDownloadLink } from '#/lib/download'
import { MAX_TEXT_PREVIEW_BYTES, previewKind } from '#/lib/file-types'
import { formatBytes, previewUrl } from '#/lib/format'
import type { DriveEntry } from '#/lib/types'

export function PreviewModal({
  files,
  index,
  onIndexChange,
  onClose,
}: {
  files: Array<DriveEntry>
  index: number | null
  onIndexChange: (index: number) => void
  onClose: () => void
}) {
  const isMobile = useMediaQuery('(max-width: 48em)')
  const file = index !== null ? files[index] : undefined
  const hasPrev = index !== null && index > 0
  const hasNext = index !== null && index < files.length - 1

  const prev = () => hasPrev && onIndexChange(index - 1)
  const next = () => hasNext && onIndexChange(index + 1)

  useHotkeys(
    file
      ? [
          ['ArrowLeft', prev],
          ['ArrowRight', next],
        ]
      : [],
  )

  return (
    <Modal
      opened={!!file}
      onClose={onClose}
      size="min(1200px, 95vw)"
      fullScreen={isMobile}
      centered
      padding="md"
      title={
        file && (
          <Group gap="xs" wrap="nowrap" maw="60vw">
            <FileIcon entry={file} />
            <Text fw={600} className="drive-name">
              {file.name}
            </Text>
            <Text c="dimmed" size="sm" style={{ flexShrink: 0 }}>
              {formatBytes(file.size)}
            </Text>
          </Group>
        )
      }
    >
      {file && (
        <Stack>
          <Box mih={200}>
            <PreviewBody key={file.path} file={file} />
          </Box>
          <Group justify="space-between">
            <Group gap="xs">
              <ActionIcon
                variant="default"
                size="lg"
                onClick={prev}
                disabled={!hasPrev}
                aria-label="Previous file"
              >
                <IconChevronLeft size={18} />
              </ActionIcon>
              <ActionIcon
                variant="default"
                size="lg"
                onClick={next}
                disabled={!hasNext}
                aria-label="Next file"
              >
                <IconChevronRight size={18} />
              </ActionIcon>
              <Text size="sm" c="dimmed">
                {index! + 1} / {files.length}
              </Text>
            </Group>
            <Group gap="xs">
              <Tooltip label="Create a one-time link to share">
                <Button
                  variant="default"
                  leftSection={<IconLink size={16} />}
                  onClick={() => shareDownloadLink(file.path)}
                >
                  Share link
                </Button>
              </Tooltip>
              <Button
                leftSection={<IconDownload size={16} />}
                onClick={() => downloadFile(file.path)}
              >
                Download
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}

function PreviewBody({ file }: { file: DriveEntry }) {
  const src = previewUrl(file.path)
  const kind = previewKind(file.name, file.mime)

  switch (kind) {
    case 'image':
      return (
        <Center>
          <Image
            src={src}
            alt={file.name}
            fit="contain"
            mah="72vh"
            w="auto"
            maw="100%"
          />
        </Center>
      )
    case 'video':
      return (
        <Center>
          <video
            src={src}
            controls
            autoPlay
            preload="metadata"
            style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: 8 }}
          />
        </Center>
      )
    case 'audio':
      return (
        <Center h={200}>
          <audio
            src={src}
            controls
            autoPlay
            style={{ width: '100%', maxWidth: 520 }}
          />
        </Center>
      )
    case 'pdf':
      return (
        <iframe
          src={src}
          title={file.name}
          style={{ width: '100%', height: '75vh', border: 0, borderRadius: 8 }}
        />
      )
    case 'text':
      return <TextPreview src={src} size={file.size} />
    default:
      return <NoPreview file={file} />
  }
}

function TextPreview({ src, size }: { src: string; size: number }) {
  const tooBig = size > MAX_TEXT_PREVIEW_BYTES
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (tooBig) return
    const ctrl = new AbortController()
    fetch(src, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`Failed to load (${r.status})`)
        setText(await r.text())
      })
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted)
          setError(err instanceof Error ? err.message : 'Failed to load')
      })
    return () => ctrl.abort()
  }, [src, tooBig])

  if (tooBig) {
    return (
      <Center h={200}>
        <Text c="dimmed">
          File is too large to preview ({formatBytes(size)}). Download it
          instead.
        </Text>
      </Center>
    )
  }
  if (error) {
    return (
      <Center h={200}>
        <Text c="red">{error}</Text>
      </Center>
    )
  }
  if (text === null) {
    return (
      <Center h={200}>
        <Loader size="sm" />
      </Center>
    )
  }
  return (
    <ScrollArea.Autosize mah="72vh" type="auto">
      <Code block className="preview-text">
        {text || ' '}
      </Code>
    </ScrollArea.Autosize>
  )
}

function NoPreview({ file }: { file: DriveEntry }) {
  return (
    <Center h={260}>
      <Stack align="center" gap="xs">
        <FileIcon entry={file} size={56} />
        <Text fw={500}>No preview available</Text>
        <Text c="dimmed" size="sm">
          {file.mime ?? 'Unknown file type'}
        </Text>
      </Stack>
    </Center>
  )
}
