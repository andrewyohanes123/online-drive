import {
  ActionIcon,
  Button,
  Collapse,
  Group,
  Loader,
  Paper,
  Progress,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import {
  IconAlertCircle,
  IconAlertTriangleFilled,
  IconChevronDown,
  IconChevronUp,
  IconCircleCheckFilled,
  IconRefresh,
  IconX,
} from '@tabler/icons-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { FileIcon } from './FileIcon'
import { AnchorLink } from '#/components/links'
import {
  folderLabel,
  formatBytes,
  formatDuration,
  parentOf,
} from '#/lib/format'
import { isActive, uploads } from '#/lib/upload'
import type { UploadItem } from '#/lib/upload'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function summarize(items: Array<UploadItem>) {
  let active = 0
  let done = 0
  let failed = 0
  let canceled = 0
  let totalBytes = 0
  let loadedBytes = 0
  for (const it of items) {
    if (it.status === 'canceled') {
      canceled++
      continue
    }
    if (it.status === 'error') {
      failed++
      continue
    }
    totalBytes += it.size
    if (it.status === 'done') {
      done++
      loadedBytes += it.size
    } else {
      active++
      loadedBytes += it.loaded
    }
  }
  return { active, done, failed, canceled, totalBytes, loadedBytes }
}

/** Smoothed upload throughput in bytes/second while something is uploading. */
function useThroughput(loadedBytes: number, running: boolean) {
  const loadedRef = useRef(loadedBytes)
  loadedRef.current = loadedBytes
  const [rate, setRate] = useState(0)
  useEffect(() => {
    if (!running) {
      setRate(0)
      return
    }
    let prev = loadedRef.current
    let prevT = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      const cur = loadedRef.current
      const instant = Math.max(0, (cur - prev) / ((now - prevT) / 1000))
      prev = cur
      prevT = now
      setRate((r) => (r === 0 ? instant : r * 0.7 + instant * 0.3))
    }, 1000)
    return () => clearInterval(id)
  }, [running])
  return rate
}

export function UploadPanel() {
  const items = useSyncExternalStore(
    uploads.subscribe,
    uploads.getSnapshot,
    uploads.getServerSnapshot,
  )
  const [collapsed, setCollapsed] = useState(false)
  const s = useMemo(() => summarize(items), [items])
  const rate = useThroughput(s.loadedBytes, s.active > 0)
  const pct = s.totalBytes
    ? Math.floor((s.loadedBytes / s.totalBytes) * 100)
    : 0

  // Toast when a batch finishes (the panel itself stays until the user closes it).
  const prevActive = useRef(0)
  useEffect(() => {
    if (prevActive.current > 0 && s.active === 0) {
      const dirs = new Set(
        items.filter((i) => i.status === 'done').map((i) => i.dir),
      )
      const where = dirs.size === 1 ? folderLabel([...dirs][0]) : 'your drive'
      notifications.show(
        s.failed
          ? {
              color: 'orange',
              title: 'Upload finished with errors',
              message: `${s.done} uploaded, ${s.failed} failed`,
            }
          : {
              color: 'teal',
              title: 'Upload complete',
              message: `${plural(s.done, 'file')} uploaded to ${where}`,
            },
      )
    }
    prevActive.current = s.active
  }, [s.active, s.done, s.failed, items])

  if (items.length === 0) return null

  const title = s.active
    ? `Uploading ${plural(s.active, 'item')}`
    : s.failed
      ? `${s.done} uploaded, ${s.failed} failed`
      : s.done
        ? `${plural(s.done, 'upload')} complete`
        : `${plural(s.canceled, 'upload')} canceled`

  const remaining = s.totalBytes - s.loadedBytes
  const eta = rate > 0 ? formatDuration(remaining / rate) : ''
  const detail = s.active
    ? [
        `${pct}%`,
        `${formatBytes(s.loadedBytes)} of ${formatBytes(s.totalBytes)}`,
        rate > 0 ? `${formatBytes(rate)}/s` : null,
        eta ? `${eta} left` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null

  const closePanel = () => {
    if (!s.active) return uploads.clearFinished()
    modals.openConfirmModal({
      title: 'Cancel all uploads?',
      centered: true,
      children: (
        <Text size="sm">
          {plural(s.active, 'upload')} in progress will be stopped. Files that
          already finished are kept.
        </Text>
      ),
      labels: { confirm: 'Cancel uploads', cancel: 'Keep uploading' },
      confirmProps: { color: 'red' },
      onConfirm: () => {
        uploads.cancelAll()
      },
    })
  }

  const statusIcon = s.active ? (
    <Loader size={16} />
  ) : s.failed ? (
    <IconAlertTriangleFilled size={18} color="var(--mantine-color-orange-6)" />
  ) : s.done ? (
    <IconCircleCheckFilled size={18} color="var(--mantine-color-teal-6)" />
  ) : (
    <IconAlertCircle size={18} color="var(--mantine-color-dimmed)" />
  )

  return (
    <Paper
      component="section"
      role="region"
      aria-label="Uploads"
      shadow="lg"
      withBorder
      radius="md"
      w={400}
      maw="calc(100vw - 32px)"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 16,
        zIndex: 190, // above AppShell (100), below modals (200)
        overflow: 'clip',
      }}
    >
      <Group
        justify="space-between"
        wrap="nowrap"
        px="md"
        py="xs"
        gap="xs"
        bg="var(--mantine-color-default-hover)"
      >
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          {statusIcon}
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Text fw={600} size="sm" aria-live="polite" className="drive-name">
              {title}
            </Text>
            {detail && (
              <Text size="xs" c="dimmed">
                {detail}
              </Text>
            )}
          </Stack>
        </Group>
        <Group gap={4} wrap="nowrap">
          {!s.active && s.failed + s.canceled > 0 && (
            <Button
              size="compact-xs"
              variant="subtle"
              leftSection={<IconRefresh size={12} />}
              onClick={() => uploads.retryFailed()}
            >
              Retry
            </Button>
          )}
          <Tooltip label={collapsed ? 'Expand' : 'Collapse'}>
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand uploads' : 'Collapse uploads'}
              aria-expanded={!collapsed}
            >
              {collapsed ? (
                <IconChevronUp size={16} />
              ) : (
                <IconChevronDown size={16} />
              )}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={s.active ? 'Cancel all uploads' : 'Close'}>
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={closePanel}
              aria-label={s.active ? 'Cancel all uploads' : 'Close uploads'}
            >
              <IconX size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      {s.active > 0 && (
        <Progress
          value={pct}
          size="xs"
          radius={0}
          aria-label="Total upload progress"
        />
      )}
      <Collapse expanded={!collapsed}>
        <ScrollArea.Autosize mah={300} type="auto">
          <Stack gap={0} py={4}>
            {items.map((item) => (
              <UploadRow key={item.id} item={item} />
            ))}
          </Stack>
        </ScrollArea.Autosize>
      </Collapse>
    </Paper>
  )
}

function UploadRow({ item }: { item: UploadItem }) {
  const pct = item.size ? Math.floor((item.loaded / item.size) * 100) : 0
  const savedPath = item.savedPath ?? item.relativePath
  const folder = parentOf(
    item.savedPath ?? [item.dir, item.relativePath].filter(Boolean).join('/'),
  )
  const renamed = !!item.savedName && item.savedName !== item.name

  return (
    <Group gap="sm" px="md" py={6} wrap="nowrap" data-status={item.status}>
      <FileIcon entry={{ type: 'file', name: item.name, mime: item.mime }} />
      <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
        <Text size="sm" className="drive-name" title={savedPath}>
          {item.relativePath}
        </Text>

        {item.status === 'queued' && (
          <Text size="xs" c="dimmed">
            Waiting… · {formatBytes(item.size)}
          </Text>
        )}

        {item.status === 'uploading' && (
          <>
            <Text size="xs" c="dimmed">
              Uploading · {pct}% · {formatBytes(item.loaded)} of{' '}
              {formatBytes(item.size)}
            </Text>
            <Progress
              value={pct}
              size="xs"
              aria-label={`${item.name} progress`}
            />
          </>
        )}

        {item.status === 'done' && (
          <Text
            size="xs"
            c="var(--mantine-color-teal-text)"
            className="drive-name"
          >
            Uploaded to{' '}
            <AnchorLink
              to="/drive/$"
              params={{ _splat: folder }}
              size="xs"
              fw={600}
              c="var(--mantine-color-teal-text)"
            >
              {folderLabel(folder)}
            </AnchorLink>
            {renamed && ` · saved as “${item.savedName}”`}
          </Text>
        )}

        {item.status === 'error' && (
          <Text size="xs" c="var(--mantine-color-red-text)">
            Failed: {item.error}
          </Text>
        )}

        {item.status === 'canceled' && (
          <Text size="xs" c="dimmed">
            Canceled
          </Text>
        )}
      </Stack>

      {isActive(item) && (
        <Tooltip label="Cancel">
          <ActionIcon
            size="sm"
            variant="subtle"
            color="gray"
            onClick={() => uploads.cancel(item.id)}
            aria-label={`Cancel upload of ${item.name}`}
          >
            <IconX size={14} />
          </ActionIcon>
        </Tooltip>
      )}
      {item.status === 'done' && (
        <IconCircleCheckFilled
          size={20}
          color="var(--mantine-color-teal-6)"
          aria-label="Uploaded"
        />
      )}
      {(item.status === 'error' || item.status === 'canceled') && (
        <Group gap={4} wrap="nowrap">
          {item.status === 'error' && (
            <IconAlertCircle
              size={18}
              color="var(--mantine-color-red-6)"
              aria-hidden
            />
          )}
          <Tooltip label="Retry">
            <ActionIcon
              size="sm"
              variant="subtle"
              onClick={() => uploads.retry(item.id)}
              aria-label={`Retry upload of ${item.name}`}
            >
              <IconRefresh size={14} />
            </ActionIcon>
          </Tooltip>
        </Group>
      )}
    </Group>
  )
}
