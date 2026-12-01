import {
  Anchor,
  Breadcrumbs,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  NavLink,
  ScrollArea,
  Text,
} from '@mantine/core'
import { IconChevronRight, IconFolderFilled } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { errorMessage } from '#/lib/errors'
import { parentOf } from '#/lib/format'
import type { DriveEntry } from '#/lib/types'
import { listDir } from '#/server/fns/drive'

export function MoveDialog({
  paths,
  startPath,
  onClose,
  onMove,
}: {
  /** entries being moved; null = closed */
  paths: Array<string> | null
  startPath: string
  onClose: () => void
  onMove: (destination: string) => Promise<void>
}) {
  const opened = paths !== null
  const [browse, setBrowse] = useState(startPath)
  const [folders, setFolders] = useState<Array<DriveEntry> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    if (opened) {
      setBrowse(startPath)
      setMoving(false)
    }
  }, [opened, startPath])

  useEffect(() => {
    if (!opened) return
    let cancelled = false
    setFolders(null)
    setError(null)
    listDir({ data: { path: browse } })
      .then((res) => {
        if (!cancelled)
          setFolders(res.entries.filter((e) => e.type === 'folder'))
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [opened, browse])

  const movingPaths = paths ?? []
  const isInvalidTarget = (target: string) =>
    movingPaths.some((p) => target === p || target.startsWith(`${p}/`))
  const alreadyThere = movingPaths.every((p) => parentOf(p) === browse)
  const segments = browse ? browse.split('/') : []

  const submit = async () => {
    setMoving(true)
    try {
      await onMove(browse)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setMoving(false)
    }
  }

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Move ${movingPaths.length} item${movingPaths.length === 1 ? '' : 's'}`}
      centered
    >
      <Breadcrumbs
        separator={<IconChevronRight size={12} />}
        separatorMargin={4}
        mb="sm"
      >
        {[{ label: 'My Drive', path: '' }]
          .concat(
            segments.map((s, i) => ({
              label: s,
              path: segments.slice(0, i + 1).join('/'),
            })),
          )
          .map((c) => (
            <Anchor key={c.path} size="sm" onClick={() => setBrowse(c.path)}>
              {c.label}
            </Anchor>
          ))}
      </Breadcrumbs>
      <ScrollArea
        h={280}
        type="auto"
        style={{
          border: '1px solid var(--mantine-color-default-border)',
          borderRadius: 8,
        }}
      >
        {folders === null && !error && (
          <Center h={260}>
            <Loader size="sm" />
          </Center>
        )}
        {error && (
          <Text c="red" size="sm" p="sm">
            {error}
          </Text>
        )}
        {folders?.length === 0 && (
          <Text c="dimmed" size="sm" p="sm">
            No subfolders
          </Text>
        )}
        {folders?.map((f) => (
          <NavLink
            key={f.path}
            label={f.name}
            leftSection={
              <IconFolderFilled
                size={18}
                color="var(--mantine-color-yellow-5)"
              />
            }
            rightSection={<IconChevronRight size={14} />}
            disabled={isInvalidTarget(f.path)}
            onClick={() => setBrowse(f.path)}
          />
        ))}
      </ScrollArea>
      <Group justify="flex-end" mt="lg">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={submit}
          loading={moving}
          disabled={alreadyThere || isInvalidTarget(browse)}
        >
          Move here
        </Button>
      </Group>
    </Modal>
  )
}
