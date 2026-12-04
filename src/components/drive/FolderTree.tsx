import { ActionIcon, Loader, Text, Tree, useTree } from '@mantine/core'
import type { RenderTreeNodePayload, TreeNodeData } from '@mantine/core'
import {
  IconChevronRight,
  IconFolder,
  IconFolderFilled,
  IconFolderOpen,
} from '@tabler/icons-react'
import { useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LinkBadge } from './FileIcon'
import { AnchorLink } from '#/components/links'
import { useDropDelegate } from '#/lib/dnd'
import { onDriveChanged } from '#/lib/drive-events'
import { useTransfer } from '#/lib/drive-ops'
import type { FolderNode } from '#/lib/types'
import { listFolders } from '#/server/fns/drive'

// Tree node values are "/" + drive path, so the root ("" path) has a non-empty value.
const ROOT = '/'
const toValue = (path: string) => `/${path}`
const toPath = (value: string) => value.slice(1)

/** "a/b/c" → ["", "a", "a/b", "a/b/c"] */
function chain(path: string): Array<string> {
  const segs = path ? path.split('/') : []
  return ['', ...segs.map((_, i) => segs.slice(0, i + 1).join('/'))]
}

const MAX_PATHS_PER_REQUEST = 64
/** hovering a collapsed folder this long while dragging expands it */
const SPRING_OPEN_MS = 700

/**
 * Sidebar folder tree. Children are loaded lazily on expand; the branch leading to the
 * current folder is loaded, expanded and selected on every navigation, and every loaded
 * node is refreshed when the drive changes (notifyDriveChanged).
 */
export function FolderTree({ currentPath }: { currentPath: string | null }) {
  const router = useRouter()
  const [childrenByPath, setChildrenByPath] = useState<
    Record<string, Array<FolderNode>>
  >({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    [ROOT]: true,
  })
  const loadedRef = useRef(childrenByPath)
  loadedRef.current = childrenByPath

  const load = useCallback(async (paths: Array<string>) => {
    for (let i = 0; i < paths.length; i += MAX_PATHS_PER_REQUEST) {
      const batch = paths.slice(i, i + MAX_PATHS_PER_REQUEST)
      const res = await listFolders({ data: { paths: batch } })
      setChildrenByPath((prev) => ({ ...prev, ...res }))
    }
  }, [])

  const tree = useTree({
    expandedState: expanded,
    onExpandedStateChange: setExpanded,
    selectedState: currentPath === null ? [] : [toValue(currentPath)],
    onLoadChildren: (value) => load([toPath(value)]),
  })

  // follow the route: (re)load the branch to the current folder and expand it.
  // Off the drive (e.g. /admin/users) still load the root so the tree is never empty.
  useEffect(() => {
    let cancelled = false
    const branch = currentPath === null ? [''] : chain(currentPath)
    load(branch)
      .then(() => {
        if (cancelled) return
        setExpanded((prev) => ({
          ...prev,
          ...Object.fromEntries(branch.map((p) => [toValue(p), true])),
        }))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [currentPath, load])

  // refresh everything we have loaded when folders are created/renamed/moved/deleted
  useEffect(
    () =>
      onDriveChanged(() => {
        void load(Object.keys(loadedRef.current)).catch(() => {})
      }),
    [load],
  )

  const data = useMemo<Array<TreeNodeData>>(() => {
    const hasKids = (path: string, fallback: boolean) => {
      const loaded = childrenByPath[path] as Array<FolderNode> | undefined
      return loaded ? loaded.length > 0 : fallback
    }
    const build = (path: string): Array<TreeNodeData> | undefined =>
      (childrenByPath[path] as Array<FolderNode> | undefined)?.map((f) => ({
        value: toValue(f.path),
        label: f.name,
        hasChildren: hasKids(f.path, f.hasChildren),
        nodeProps: { isLink: f.isLink },
        children: build(f.path),
      }))
    return [
      {
        value: ROOT,
        label: 'My Drive',
        hasChildren: hasKids('', true),
        children: build(''),
      },
    ]
  }, [childrenByPath])

  // drag & drop: every row is a folder target; collapsed folders spring open on hover
  const transfer = useTransfer()
  const treeRef = useRef(tree)
  treeRef.current = tree
  const springTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(springTimer.current), [])
  const dropHandlers = useDropDelegate({
    onDrop: (dest, mode, drag) => void transfer(drag.paths, dest, mode),
    onHover: (dest) => {
      clearTimeout(springTimer.current)
      if (dest === null) return
      springTimer.current = setTimeout(() => {
        const value = toValue(dest)
        if (!treeRef.current.expandedState[value]) treeRef.current.expand(value)
      }, SPRING_OPEN_MS)
    },
  })

  // Enter on a focused tree item opens that folder (arrow keys come from Mantine's Tree)
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter') return
    const value = (event.target as HTMLElement)
      .querySelector('[data-value]')
      ?.getAttribute('data-value')
    if (value === null || value === undefined) return
    event.preventDefault()
    void router.navigate({ to: '/drive/$', params: { _splat: toPath(value) } })
  }

  return (
    <div {...dropHandlers}>
      <Tree
        data={data}
        tree={tree}
        expandOnClick={false}
        selectOnClick={false}
        levelOffset={14}
        aria-label="Folders"
        onKeyDown={onKeyDown}
        renderNode={(payload) => <FolderTreeNode {...payload} />}
      />
      {!('' in childrenByPath) && (
        <Loader size="xs" ml={42} mt={6} aria-label="Loading folders" />
      )}
    </div>
  )
}

function FolderTreeNode({
  node,
  expanded,
  hasChildren,
  selected,
  isLoading,
  elementProps,
  tree,
}: RenderTreeNodePayload) {
  const path = toPath(node.value)
  const isRoot = node.value === ROOT
  const isLink = !!(node.nodeProps as { isLink?: boolean } | undefined)?.isLink
  const label = String(node.label)
  const Icon = isRoot
    ? IconFolderFilled
    : expanded && hasChildren
      ? IconFolderOpen
      : IconFolder

  return (
    <div
      {...elementProps}
      className={`${elementProps.className} tree-row`}
      data-selected={selected || undefined}
      data-drop-path={path}
    >
      <ActionIcon
        size="sm"
        variant="subtle"
        color="gray"
        tabIndex={-1}
        aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
        style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
        onClick={(e) => {
          e.stopPropagation()
          tree.toggleExpanded(node.value)
        }}
      >
        {isLoading ? (
          <Loader size={10} />
        ) : (
          <IconChevronRight
            size={14}
            className="tree-chevron"
            data-expanded={expanded || undefined}
          />
        )}
      </ActionIcon>
      <AnchorLink
        to="/drive/$"
        params={{ _splat: path }}
        className="tree-link"
        underline="never"
        tabIndex={-1}
        data-value={node.value}
        draggable={false}
      >
        <Icon
          size={18}
          className="tree-icon"
          color={isRoot ? 'var(--mantine-color-blue-6)' : undefined}
        />
        <Text size="sm" className="drive-name" fw={selected ? 600 : 400}>
          {label}
        </Text>
        {isLink && <LinkBadge size={12} />}
      </AnchorLink>
    </div>
  )
}
