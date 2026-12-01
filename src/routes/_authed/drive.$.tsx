import {
  Affix,
  Button,
  Center,
  Group,
  Menu,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  VisuallyHidden,
} from '@mantine/core'
import { Dropzone } from '@mantine/dropzone'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import {
  IconArrowsMove,
  IconCloudUpload,
  IconDownload,
  IconFileUpload,
  IconFolderPlus,
  IconFolderUp,
  IconLayoutGrid,
  IconList,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useMemo, useRef, useState } from 'react'
import { DriveBreadcrumbs } from '#/components/drive/DriveBreadcrumbs'
import { ButtonLink } from '#/components/links'
import type { EntryActions, SortState } from '#/components/drive/EntryMenu'
import { FileGrid } from '#/components/drive/FileGrid'
import { FileTable } from '#/components/drive/FileTable'
import { MoveDialog } from '#/components/drive/MoveDialog'
import { NameDialog } from '#/components/drive/NameDialog'
import { PreviewModal } from '#/components/drive/PreviewModal'
import { downloadFile, shareDownloadLink } from '#/lib/download'
import { errorMessage, notifyError } from '#/lib/errors'
import { parentOf } from '#/lib/format'
import type { DriveEntry } from '#/lib/types'
import { uploads } from '#/lib/upload'
import { notifyDriveChanged } from '#/lib/drive-events'
import { saveDriveView } from '#/lib/view-pref'
import type { DriveView } from '#/lib/view-pref'
import {
  createFolder,
  deleteEntries,
  listDir,
  moveEntries,
  renameEntry,
} from '#/server/fns/drive'

export const Route = createFileRoute('/_authed/drive/$')({
  loader: ({ params }) => listDir({ data: { path: params._splat ?? '' } }),
  head: ({ loaderData }) => ({
    meta: [
      {
        title: `${loaderData?.path ? loaderData.path.split('/').pop() : 'My Drive'} · Online Drive`,
      },
    ],
  }),
  component: DrivePage,
  errorComponent: DriveError,
})

type NameDialogState =
  { mode: 'create' } | { mode: 'rename'; entry: DriveEntry } | null

function DrivePage() {
  const listing = Route.useLoaderData()
  const { auth } = Route.useRouteContext()
  // initial value comes from the od_view cookie (read during SSR) → no flicker
  const [view, setView] = useState<DriveView>(auth.ui.driveView)
  const changeView = (next: DriveView) => {
    setView(next)
    saveDriveView(next)
  }
  // remount per folder so selection / filter / preview state resets on navigation
  return (
    <DriveView
      key={listing.path}
      path={listing.path}
      entries={listing.entries}
      view={view}
      onViewChange={changeView}
    />
  )
}

function DriveView({
  path,
  entries,
  view,
  onViewChange,
}: {
  path: string
  entries: Array<DriveEntry>
  view: DriveView
  onViewChange: (view: DriveView) => void
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<SortState>({ key: 'name', dir: 'asc' })
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null)
  const [movePaths, setMovePaths] = useState<Array<string> | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const list = q
      ? entries.filter((e) => e.name.toLowerCase().includes(q))
      : [...entries]
    const mul = sort.dir === 'asc' ? 1 : -1
    return list.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
      if (sort.key === 'size') return (a.size - b.size) * mul
      if (sort.key === 'modified') return (a.modifiedAt - b.modifiedAt) * mul
      return (
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        }) * mul
      )
    })
  }, [entries, filter, sort])

  const files = useMemo(
    // previewable files (broken links have nothing to show)
    () => visible.filter((e) => e.type === 'file' && !e.broken),
    [visible],
  )
  const selectedEntries = visible.filter((e) => selected.has(e.path))

  const refresh = async () => {
    notifyDriveChanged() // folder tree + other caches
    await router.invalidate()
  }
  const upload = (picked: Array<File>) => {
    if (picked.length) uploads.enqueue(path, picked)
  }

  const confirmDelete = (targets: Array<DriveEntry>) => {
    const label =
      targets.length === 1 ? `"${targets[0].name}"` : `${targets.length} items`
    const realFolder = targets.some((t) => t.type === 'folder' && !t.isLink)
    const hasLinks = targets.some((t) => t.isLink)
    const onlyLinks = targets.every((t) => t.isLink)
    modals.openConfirmModal({
      title: `Delete ${label}?`,
      centered: true,
      children: (
        <Stack gap="xs">
          {!onlyLinks && (
            <Text size="sm">
              This permanently deletes {label} from disk
              {realFolder ? ', including everything inside the folder' : ''}.
              This cannot be undone.
            </Text>
          )}
          {hasLinks && (
            <Text size="sm" c={onlyLinks ? undefined : 'dimmed'}>
              Symbolic links are removed; the files and folders they point to
              are not touched.
            </Text>
          )}
        </Stack>
      ),
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await deleteEntries({ data: { paths: targets.map((t) => t.path) } })
          setSelected(new Set())
          notifications.show({ message: `Deleted ${label}` })
          await refresh()
        } catch (err) {
          notifyError(err, 'Delete failed')
        }
      },
    })
  }

  const actions: EntryActions = {
    open: (entry) => {
      if (entry.broken) return
      if (entry.type === 'folder') {
        void router.navigate({ to: '/drive/$', params: { _splat: entry.path } })
      } else {
        setPreviewIndex(files.findIndex((f) => f.path === entry.path))
      }
    },
    download: (entry) => void downloadFile(entry.path),
    share: (entry) => void shareDownloadLink(entry.path),
    rename: (entry) => setNameDialog({ mode: 'rename', entry }),
    move: (entry) => setMovePaths([entry.path]),
    remove: (entry) => confirmDelete([entry]),
  }

  const singleFile =
    selectedEntries.length === 1 &&
    selectedEntries[0].type === 'file' &&
    !selectedEntries[0].broken
      ? selectedEntries[0]
      : null

  return (
    <Stack gap="md">
      <Group justify="space-between" align="center" wrap="wrap" gap="sm">
        <DriveBreadcrumbs path={path} />
        <Group gap="sm">
          <SegmentedControl
            value={view}
            onChange={(v) => onViewChange(v)}
            aria-label="View"
            data={[
              {
                value: 'list',
                label: (
                  <Center>
                    <IconList size={16} />
                    <VisuallyHidden>List view</VisuallyHidden>
                  </Center>
                ),
              },
              {
                value: 'grid',
                label: (
                  <Center>
                    <IconLayoutGrid size={16} />
                    <VisuallyHidden>Grid view</VisuallyHidden>
                  </Center>
                ),
              },
            ]}
          />
          <TextInput
            placeholder="Filter this folder"
            leftSection={<IconSearch size={16} />}
            value={filter}
            onChange={(e) => setFilter(e.currentTarget.value)}
            w={220}
          />
          <Menu position="bottom-end" shadow="md" width={200}>
            <Menu.Target>
              <Button leftSection={<IconPlus size={18} />}>New</Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item
                leftSection={<IconFolderPlus size={16} />}
                onClick={() => setNameDialog({ mode: 'create' })}
              >
                New folder
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconFileUpload size={16} />}
                onClick={() => fileInput.current?.click()}
              >
                Upload files
              </Menu.Item>
              <Menu.Item
                leftSection={<IconFolderUp size={16} />}
                onClick={() => folderInput.current?.click()}
              >
                Upload folder
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          upload(Array.from(e.currentTarget.files ?? []))
          e.currentTarget.value = ''
        }}
      />
      <input
        ref={(el) => {
          folderInput.current = el
          el?.setAttribute('webkitdirectory', '')
        }}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          upload(Array.from(e.currentTarget.files ?? []))
          e.currentTarget.value = ''
        }}
      />

      {entries.length === 0 ? (
        <EmptyFolder onUpload={() => fileInput.current?.click()} />
      ) : visible.length === 0 ? (
        <Center py="xl">
          <Text c="dimmed">Nothing matches “{filter}”.</Text>
        </Center>
      ) : view === 'grid' ? (
        <FileGrid
          entries={visible}
          selected={selected}
          onSelectedChange={setSelected}
          sort={sort}
          onSortChange={setSort}
          actions={actions}
        />
      ) : (
        <FileTable
          entries={visible}
          selected={selected}
          onSelectedChange={setSelected}
          sort={sort}
          onSortChange={setSort}
          actions={actions}
        />
      )}

      <Dropzone.FullScreen onDrop={upload} multiple>
        <Center h="100%">
          <Stack align="center" gap="xs" style={{ pointerEvents: 'none' }}>
            <Dropzone.Accept>
              <IconCloudUpload size={64} color="var(--mantine-color-blue-6)" />
            </Dropzone.Accept>
            <Dropzone.Idle>
              <IconCloudUpload size={64} color="var(--mantine-color-dimmed)" />
            </Dropzone.Idle>
            <Text size="xl" fw={600}>
              Drop files or folders to upload
            </Text>
            <Text c="dimmed">
              into {path ? `“${path.split('/').pop()}”` : 'My Drive'}
            </Text>
          </Stack>
        </Center>
      </Dropzone.FullScreen>

      {selectedEntries.length > 0 && (
        <Affix
          position={{ bottom: 24, left: '50%' }}
          style={{ transform: 'translateX(-50%)' }}
          zIndex={190}
        >
          <Paper shadow="xl" withBorder radius="xl" px="md" py={8}>
            <Group gap="xs" wrap="nowrap">
              <Text size="sm" fw={600} mr="xs">
                {selectedEntries.length} selected
              </Text>
              {singleFile && (
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconDownload size={14} />}
                  onClick={() => actions.download(singleFile)}
                >
                  Download
                </Button>
              )}
              <Button
                size="xs"
                variant="light"
                leftSection={<IconArrowsMove size={14} />}
                onClick={() => setMovePaths(selectedEntries.map((e) => e.path))}
              >
                Move
              </Button>
              <Button
                size="xs"
                variant="light"
                color="red"
                leftSection={<IconTrash size={14} />}
                onClick={() => confirmDelete(selectedEntries)}
              >
                Delete
              </Button>
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                onClick={() => setSelected(new Set())}
                px={6}
                aria-label="Clear selection"
              >
                <IconX size={14} />
              </Button>
            </Group>
          </Paper>
        </Affix>
      )}

      <PreviewModal
        files={files}
        index={previewIndex}
        onIndexChange={setPreviewIndex}
        onClose={() => setPreviewIndex(null)}
      />

      <NameDialog
        opened={nameDialog !== null}
        title={nameDialog?.mode === 'rename' ? 'Rename' : 'New folder'}
        label="Name"
        initialValue={
          nameDialog?.mode === 'rename'
            ? nameDialog.entry.name
            : 'Untitled folder'
        }
        submitLabel={nameDialog?.mode === 'rename' ? 'Rename' : 'Create'}
        selectBaseName={
          nameDialog?.mode === 'rename' && nameDialog.entry.type === 'file'
        }
        onClose={() => setNameDialog(null)}
        onSubmit={async (name) => {
          if (nameDialog?.mode === 'rename') {
            await renameEntry({ data: { path: nameDialog.entry.path, name } })
            setSelected(new Set())
          } else {
            await createFolder({ data: { parent: path, name } })
          }
          await refresh()
        }}
      />

      <MoveDialog
        paths={movePaths}
        startPath={movePaths?.length ? parentOf(movePaths[0]) : path}
        onClose={() => setMovePaths(null)}
        onMove={async (destination) => {
          await moveEntries({ data: { paths: movePaths ?? [], destination } })
          setSelected(new Set())
          notifications.show({
            message: `Moved to ${destination || 'My Drive'}`,
          })
          await refresh()
        }}
      />
    </Stack>
  )
}

function EmptyFolder({ onUpload }: { onUpload: () => void }) {
  return (
    <Paper withBorder radius="md" py={64} style={{ borderStyle: 'dashed' }}>
      <Stack align="center" gap="sm">
        <ThemeIcon size={64} radius="xl" variant="light">
          <IconCloudUpload size={34} />
        </ThemeIcon>
        <Title order={4}>This folder is empty</Title>
        <Text c="dimmed" size="sm">
          Drag & drop files or folders anywhere on this page
        </Text>
        <Button variant="light" onClick={onUpload} mt="xs">
          Choose files
        </Button>
      </Stack>
    </Paper>
  )
}

function DriveError({ error }: { error: unknown }) {
  return (
    <Center py={80}>
      <Stack align="center" gap="xs">
        <Title order={3}>Could not open this folder</Title>
        <Text c="dimmed">{errorMessage(error)}</Text>
        <ButtonLink
          to="/drive/$"
          params={{ _splat: '' }}
          variant="light"
          mt="md"
        >
          Back to My Drive
        </ButtonLink>
      </Stack>
    </Center>
  )
}
