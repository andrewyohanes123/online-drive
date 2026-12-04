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
import { useHotkeys } from '@mantine/hooks'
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
import { useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { DriveBreadcrumbs } from '#/components/drive/DriveBreadcrumbs'
import { ButtonLink } from '#/components/links'
import { KeyHint } from '#/components/ShortcutsDialog'
import { DriveContextMenu } from '#/components/drive/ContextMenu'
import type { ContextTarget } from '#/components/drive/ContextMenu'
import type { EntryActions, SortState } from '#/components/drive/EntryMenu'
import { FileGrid } from '#/components/drive/FileGrid'
import { FileTable } from '#/components/drive/FileTable'
import { MoveDialog } from '#/components/drive/MoveDialog'
import { NameDialog } from '#/components/drive/NameDialog'
import { PreviewModal } from '#/components/drive/PreviewModal'
import { TrashDrop } from '#/components/drive/TrashDrop'
import {
  clearClipboard,
  forgetPaths,
  getClipboard,
  setClipboard,
  useClipboard,
} from '#/lib/clipboard'
import type { ClipboardState } from '#/lib/clipboard'
import { startDrag, useDragState, useDropDelegate } from '#/lib/dnd'
import { downloadFile, shareDownloadLink } from '#/lib/download'
import { itemsLabel, useTransfer } from '#/lib/drive-ops'
import { errorMessage, notifyError } from '#/lib/errors'
import { parentOf } from '#/lib/format'
import {
  isActivatable,
  isInOverlay,
  isTypingTarget,
  useKeyLabels,
} from '#/lib/shortcuts'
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
  // ?preview=<name>: select and preview that file once the folder is open (Ctrl+K results)
  validateSearch: z.object({ preview: z.string().optional() }),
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

/** Why the clipboard can't be pasted into `folder` (null = it can). */
function pasteBlocker(
  clip: ClipboardState | null,
  folder: string,
): string | null {
  if (!clip) return 'Nothing to paste'
  if (
    clip.entries.some(
      (e) => folder === e.path || folder.startsWith(`${e.path}/`),
    )
  ) {
    return 'A folder cannot be pasted into itself'
  }
  if (
    clip.mode === 'cut' &&
    clip.entries.every((e) => parentOf(e.path) === folder)
  ) {
    return 'These items are already in this folder'
  }
  return null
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
  const { preview } = Route.useSearch()
  const transfer = useTransfer()
  const drag = useDragState()
  const clipboard = useClipboard()
  const { hint } = useKeyLabels()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<SortState>({ key: 'name', dir: 'asc' })
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null)
  const [movePaths, setMovePaths] = useState<Array<string> | null>(null)
  const [contextTarget, setContextTarget] = useState<ContextTarget>({
    kind: 'blank',
  })
  /** entry to reveal (select, scroll to, preview) once it is in the visible list */
  const [reveal, setReveal] = useState<string | null>(null)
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

  // ---- ?preview=<name> (from search): reveal the file, then drop the param ----
  useEffect(() => {
    if (preview === undefined) return
    const target = entries.find((e) => e.name === preview)
    if (target) {
      setFilter('')
      setReveal(target.path)
    }
    void router.navigate({
      to: '/drive/$',
      params: { _splat: path },
      search: {},
      replace: true,
    })
  }, [preview, entries, path, router])

  useEffect(() => {
    if (reveal === null || !visible.some((e) => e.path === reveal)) return
    setReveal(null)
    setSelected(new Set([reveal]))
    const index = files.findIndex((f) => f.path === reveal)
    if (index !== -1) setPreviewIndex(index)
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-entry-path="${CSS.escape(reveal)}"]`)
        ?.scrollIntoView({ block: 'center' })
    })
  }, [reveal, visible, files])

  // ---- delete ----
  const confirmDelete = (targets: Array<DriveEntry>) => {
    if (targets.length === 0) return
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
        const paths = targets.map((t) => t.path)
        try {
          await deleteEntries({ data: { paths } })
          forgetPaths(paths)
          setSelected(new Set())
          notifications.show({ message: `Deleted ${label}` })
          await refresh()
        } catch (err) {
          notifyError(err, 'Delete failed')
        }
      },
    })
  }

  // ---- clipboard (Ctrl+X / Ctrl+C / Ctrl+V and the Cut / Copy / Paste menu items) ----
  const toClipboard = (mode: 'cut' | 'copy', targets: Array<DriveEntry>) => {
    const usable = targets.filter((t) => !t.broken)
    if (usable.length === 0) return
    setClipboard(mode, usable)
    notifications.show({
      message: `${mode === 'cut' ? 'Cut' : 'Copied'} ${itemsLabel(usable.map((t) => t.path))}. Open a folder and press ${hint('paste')} to ${mode === 'cut' ? 'move' : 'copy'} ${usable.length === 1 ? 'it' : 'them'} there.`,
      autoClose: 3000,
    })
  }

  const blocker = pasteBlocker(clipboard, path)
  const paste = async () => {
    const clip = getClipboard()
    if (!clip) return
    const reason = pasteBlocker(clip, path)
    if (reason) {
      notifications.show({ message: reason })
      return
    }
    const ok = await transfer(
      clip.entries.map((e) => e.path),
      path,
      clip.mode === 'cut' ? 'move' : 'copy',
    )
    if (ok && clip.mode === 'cut') clearClipboard()
  }

  // ---- drag & drop ----
  const onEntryDragStart = (event: React.DragEvent, entry: DriveEntry) => {
    // dragging a selected entry drags the whole selection
    startDrag(event, selected.has(entry.path) ? selectedEntries : [entry])
  }
  const dropHandlers = useDropDelegate({
    onDrop: (dest, mode, dragged) => {
      void transfer(dragged.paths, dest, mode).then((ok) => {
        if (ok && mode === 'move') setSelected(new Set())
      })
    },
  })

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
    cut: (entry) => toClipboard('cut', [entry]),
    copy: (entry) => toClipboard('copy', [entry]),
    remove: (entry) => confirmDelete([entry]),
  }

  // ---- context menu ----
  const onContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    // right-clicks inside portals (menus, popovers) bubble here through React: ignore them
    if (!event.currentTarget.contains(event.target as Node)) {
      event.preventDefault()
      return
    }
    const entryPath = (event.target as Element)
      .closest('[data-entry-path]')
      ?.getAttribute('data-entry-path')
    const entry =
      entryPath == null ? undefined : visible.find((e) => e.path === entryPath)
    if (!entry) {
      setSelected(new Set())
      setContextTarget({ kind: 'blank' })
    } else if (selected.has(entry.path) && selectedEntries.length > 1) {
      setContextTarget({ kind: 'entries', entries: selectedEntries })
    } else {
      setSelected(new Set([entry.path]))
      setContextTarget({ kind: 'entries', entries: [entry] })
    }
  }

  // ---- keyboard shortcuts (Ctrl+K and ? live in the layout) ----
  const hotkey = (
    keys: string,
    run: () => boolean | void,
    opts: { skipOnButtons?: boolean } = {},
  ): [string, (e: KeyboardEvent) => void, { preventDefault: false }] => [
    keys,
    (e) => {
      if (isTypingTarget(e.target) || isInOverlay(e.target)) return
      if (opts.skipOnButtons && isActivatable(e.target)) return
      // `false` = not handled: keep the browser's default (e.g. copying selected text)
      if (run() !== false) e.preventDefault()
    },
    { preventDefault: false },
  ]
  const hasTextSelection = () => !!window.getSelection()?.toString()
  const single = selectedEntries.length === 1 ? selectedEntries[0] : null
  const deleteSelection = () => {
    if (selectedEntries.length === 0) return false
    confirmDelete(selectedEntries)
  }
  const clipSelection = (mode: 'cut' | 'copy') => () => {
    if (selectedEntries.length === 0 || hasTextSelection()) return false
    toClipboard(mode, selectedEntries)
  }
  useHotkeys(
    [
      hotkey('mod+A', () => {
        if (visible.length === 0) return false
        setSelected(new Set(visible.map((e) => e.path)))
      }),
      hotkey('Escape', () => {
        if (selected.size > 0) setSelected(new Set())
        else if (getClipboard()?.mode === 'cut') clearClipboard()
        else return false
      }),
      hotkey('Delete', deleteSelection),
      hotkey('mod+Backspace', deleteSelection),
      hotkey('F2', () => {
        if (!single) return false
        actions.rename(single)
      }),
      hotkey(
        'Enter',
        () => {
          if (!single || single.broken) return false
          actions.open(single)
        },
        { skipOnButtons: true },
      ),
      hotkey('alt+ArrowUp', () => {
        if (!path) return false
        void router.navigate({
          to: '/drive/$',
          params: { _splat: parentOf(path) },
        })
      }),
      hotkey('mod+X', clipSelection('cut')),
      hotkey('mod+C', clipSelection('copy')),
      hotkey('mod+V', () => {
        if (!getClipboard()) return false
        void paste()
      }),
      hotkey('shift+N', () => setNameDialog({ mode: 'create' })),
      hotkey('shift+U', () => fileInput.current?.click()),
    ],
    [], // inputs are filtered in `hotkey` (checkboxes must still get shortcuts)
  )

  const singleFile =
    single && single.type === 'file' && !single.broken ? single : null

  return (
    <Stack gap="md" className="drive-page">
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
          <Menu position="bottom-end" shadow="md" width={220}>
            <Menu.Target>
              <Button leftSection={<IconPlus size={18} />}>New</Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item
                leftSection={<IconFolderPlus size={16} />}
                rightSection={<KeyHint id="newFolder" />}
                onClick={() => setNameDialog({ mode: 'create' })}
              >
                New folder
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconFileUpload size={16} />}
                rightSection={<KeyHint id="upload" />}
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

      {/* The listing plus the blank space below it: right-click and drop target. Dialogs
          and floating bars are rendered outside it so their events don't bubble in. */}
      <DriveContextMenu
        target={contextTarget}
        entryActions={actions}
        selectionActions={{
          cut: (targets) => toClipboard('cut', targets),
          copy: (targets) => toClipboard('copy', targets),
          move: (targets) => setMovePaths(targets.map((t) => t.path)),
          remove: confirmDelete,
        }}
        folderActions={{
          newFolder: () => setNameDialog({ mode: 'create' }),
          uploadFiles: () => fileInput.current?.click(),
          uploadFolder: () => folderInput.current?.click(),
          paste: () => void paste(),
          pasteLabel:
            clipboard && !blocker
              ? `Paste ${itemsLabel(clipboard.entries.map((e) => e.path))}`
              : null,
          selectAll:
            visible.length > 0
              ? () => setSelected(new Set(visible.map((e) => e.path)))
              : null,
        }}
      >
        <div
          className="drive-surface"
          onContextMenu={onContextMenu}
          {...dropHandlers}
        >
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
              onEntryDragStart={onEntryDragStart}
            />
          ) : (
            <FileTable
              entries={visible}
              selected={selected}
              onSelectedChange={setSelected}
              sort={sort}
              onSortChange={setSort}
              actions={actions}
              onEntryDragStart={onEntryDragStart}
            />
          )}
        </div>
      </DriveContextMenu>

      {/* OS file drops upload; off while dragging entries around inside the page */}
      <Dropzone.FullScreen onDrop={upload} multiple active={!drag}>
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

      <TrashDrop onDrop={confirmDelete} />

      {selectedEntries.length > 0 && !drag && (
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
            forgetPaths([nameDialog.entry.path])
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
          const paths = movePaths ?? []
          await moveEntries({ data: { paths, destination } })
          forgetPaths(paths)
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
          Drag & drop files or folders anywhere on this page, or right-click for
          more options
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
