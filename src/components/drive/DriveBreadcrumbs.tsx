import {
  ActionIcon,
  Box,
  Center,
  Group,
  Loader,
  Menu,
  ScrollArea,
  Text,
} from '@mantine/core'
import {
  IconCheck,
  IconChevronRight,
  IconDots,
  IconFolderFilled,
} from '@tabler/icons-react'
import { useState } from 'react'
import { LinkBadge } from './FileIcon'
import { AnchorLink, MenuItemLink } from '#/components/links'
import { useDropDelegate } from '#/lib/dnd'
import { useTransfer } from '#/lib/drive-ops'
import type { FolderNode } from '#/lib/types'
import { listFolders } from '#/server/fns/drive'

interface Crumb {
  label: string
  path: string
}

/** Paths deeper than this fold their middle crumbs into a "…" menu (first + last two stay). */
const MAX_VISIBLE = 4

/**
 * Explorer-style breadcrumb: every folder name is followed by a chevron that opens a menu
 * of that folder's subfolders for quick navigation.
 */
export function DriveBreadcrumbs({ path }: { path: string }) {
  const segments = path ? path.split('/') : []
  const crumbs: Array<Crumb> = [
    { label: 'My Drive', path: '' },
    ...segments.map((s, i) => ({
      label: s,
      path: segments.slice(0, i + 1).join('/'),
    })),
  ]
  const nextOnPath = (i: number): string | undefined =>
    i + 1 < crumbs.length ? crumbs[i + 1].path : undefined

  // parent crumbs accept dropped entries (move up the tree); the current folder can't
  const transfer = useTransfer()
  const dropHandlers = useDropDelegate({
    onDrop: (dest, mode, drag) => void transfer(drag.paths, dest, mode),
  })

  const collapse = crumbs.length > MAX_VISIBLE
  const hidden = collapse ? crumbs.slice(1, -2) : []
  const tailStart = collapse ? crumbs.length - 2 : 1

  const item = (c: Crumb, i: number) => (
    <Group key={c.path} component="li" gap={0} wrap="nowrap">
      {i === crumbs.length - 1 ? (
        <Text
          fw={600}
          size="lg"
          className="drive-name"
          maw={280}
          px={4}
          aria-current="page"
        >
          {c.label}
        </Text>
      ) : (
        <AnchorLink
          to="/drive/$"
          params={{ _splat: c.path }}
          size="lg"
          c="dimmed"
          className="drive-name crumb-link"
          maw={200}
          px={4}
          data-drop-path={c.path}
          draggable={false}
        >
          {c.label}
        </AnchorLink>
      )}
      <SubfolderMenu folder={c} activeChild={nextOnPath(i)} />
    </Group>
  )

  return (
    <Box
      component="nav"
      aria-label="Breadcrumb"
      style={{ minWidth: 0 }}
      {...dropHandlers}
    >
      <Group component="ol" gap={2} wrap="wrap" className="crumbs">
        {item(crumbs[0], 0)}
        {collapse && (
          <Group component="li" gap={0} wrap="nowrap">
            <HiddenCrumbsMenu crumbs={hidden} />
            <SubfolderMenu
              folder={hidden[hidden.length - 1]}
              activeChild={crumbs[tailStart].path}
            />
          </Group>
        )}
        {crumbs.slice(tailStart).map((c, j) => item(c, tailStart + j))}
      </Group>
    </Box>
  )
}

/** The "…" button standing in for folded middle crumbs. */
function HiddenCrumbsMenu({ crumbs }: { crumbs: Array<Crumb> }) {
  return (
    <Menu position="bottom-start" shadow="md" width={240}>
      <Menu.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="md"
          aria-label="Show hidden path"
        >
          <IconDots size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {crumbs.map((c, i) => (
          <MenuItemLink
            key={c.path}
            to="/drive/$"
            params={{ _splat: c.path }}
            leftSection={
              <IconFolderFilled
                size={16}
                color="var(--mantine-color-yellow-5)"
              />
            }
            style={{ paddingLeft: 12 + i * 10 }}
          >
            <span className="drive-name">{c.label}</span>
          </MenuItemLink>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}

/** Chevron after a folder name: lists that folder's subfolders (loaded when opened). */
function SubfolderMenu({
  folder,
  activeChild,
}: {
  folder: Crumb
  activeChild: string | undefined
}) {
  const [opened, setOpened] = useState(false)
  const [folders, setFolders] = useState<
    Array<FolderNode> | 'loading' | 'error'
  >('loading')

  const load = () => {
    setFolders('loading')
    listFolders({ data: { paths: [folder.path] } })
      .then((res) => setFolders(res[folder.path] ?? []))
      .catch(() => setFolders('error'))
  }

  return (
    <Menu
      position="bottom-start"
      shadow="md"
      width={260}
      opened={opened}
      onChange={setOpened}
      onOpen={load}
    >
      <Menu.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={`Subfolders of ${folder.label}`}
        >
          <IconChevronRight
            size={14}
            className="crumb-chevron"
            data-open={opened || undefined}
          />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label className="drive-name">{folder.label}</Menu.Label>
        {folders === 'loading' && (
          <Center py="sm">
            <Loader size="xs" />
          </Center>
        )}
        {folders === 'error' && (
          <Text size="sm" c="red" px="sm" py={6}>
            Could not load folders
          </Text>
        )}
        {Array.isArray(folders) && folders.length === 0 && (
          <Text size="sm" c="dimmed" px="sm" py={6}>
            No subfolders
          </Text>
        )}
        {Array.isArray(folders) && folders.length > 0 && (
          <ScrollArea.Autosize mah={320} type="auto">
            {folders.map((f) => {
              const active = f.path === activeChild
              return (
                <MenuItemLink
                  key={f.path}
                  to="/drive/$"
                  params={{ _splat: f.path }}
                  data-active={active || undefined}
                  fw={active ? 600 : undefined}
                  leftSection={
                    <IconFolderFilled
                      size={16}
                      color="var(--mantine-color-yellow-5)"
                    />
                  }
                  rightSection={
                    active ? (
                      <IconCheck size={14} />
                    ) : f.isLink ? (
                      <LinkBadge size={12} />
                    ) : null
                  }
                >
                  <span className="drive-name">{f.name}</span>
                </MenuItemLink>
              )
            })}
          </ScrollArea.Autosize>
        )}
      </Menu.Dropdown>
    </Menu>
  )
}
