import {
  ActionIcon,
  AppShell,
  Avatar,
  Burger,
  Button,
  Group,
  Kbd,
  Menu,
  ScrollArea,
  Text,
  ThemeIcon,
  UnstyledButton,
  VisuallyHidden,
  useMantineColorScheme,
} from '@mantine/core'
import type { MantineColorScheme } from '@mantine/core'
import { useDisclosure, useHotkeys } from '@mantine/hooks'
import { spotlight } from '@mantine/spotlight'
import {
  IconCheck,
  IconCloud,
  IconDeviceDesktop,
  IconKey,
  IconKeyboard,
  IconLogout,
  IconMoon,
  IconSearch,
  IconSettings,
  IconSun,
  IconUsers,
} from '@tabler/icons-react'
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useLocation,
  useParams,
  useRouter,
} from '@tanstack/react-router'
import { useEffect } from 'react'
import { ChangePasswordModal } from '#/components/ChangePasswordModal'
import { KeyHint, ShortcutsDialog } from '#/components/ShortcutsDialog'
import { DriveSearch } from '#/components/drive/DriveSearch'
import { FolderTree } from '#/components/drive/FolderTree'
import { UploadPanel } from '#/components/drive/UploadPanel'
import { MenuItemLink } from '#/components/links'
import { notifyDriveChanged } from '#/lib/drive-events'
import { notifyError } from '#/lib/errors'
import { isInOverlay, isTypingTarget, useKeyLabels } from '#/lib/shortcuts'
import { uploads } from '#/lib/upload'
import { logout } from '#/server/fns/auth'

export const Route = createFileRoute('/_authed')({
  beforeLoad: ({ context, location }) => {
    if (context.auth.needsSetup) throw redirect({ to: '/setup' })
    if (!context.auth.user) {
      throw redirect({ to: '/login', search: { redirect: location.href } })
    }
    return { user: context.auth.user }
  },
  component: AuthedLayout,
})

const SCHEMES: Array<{
  value: MantineColorScheme
  label: string
  icon: typeof IconSun
}> = [
  { value: 'light', label: 'Light', icon: IconSun },
  { value: 'dark', label: 'Dark', icon: IconMoon },
  { value: 'auto', label: 'System', icon: IconDeviceDesktop },
]

function AuthedLayout() {
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const { pathname } = useLocation()
  const params = useParams({ strict: false })
  const [navOpened, nav] = useDisclosure()
  const [pwOpened, pw] = useDisclosure()
  const [keysOpened, keysHelp] = useDisclosure()
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const { keys } = useKeyLabels()

  // "?" opens the shortcut list (Ctrl/⌘+K is registered by DriveSearch)
  const openKeysHelp = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target) || isInOverlay(e.target)) return
    e.preventDefault()
    keysHelp.open()
  }
  useHotkeys(
    [
      ['shift+?', openKeysHelp, { preventDefault: false }],
      ['?', openKeysHelp, { preventDefault: false }],
    ],
    [],
  )

  const onDrive = pathname === '/drive' || pathname.startsWith('/drive/')
  const currentFolder = onDrive ? (params._splat ?? '') : null

  // refresh the listing (and the folder tree) as uploads land, debounced
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const off = uploads.onComplete(() => {
      clearTimeout(t)
      t = setTimeout(() => {
        void router.invalidate()
        notifyDriveChanged()
      }, 400)
    })
    return () => {
      clearTimeout(t)
      off()
    }
  }, [router])

  // close the mobile nav after navigating
  useEffect(() => nav.close(), [pathname, nav])

  const signOut = async () => {
    try {
      await logout()
      await router.invalidate()
      await router.navigate({ to: '/login' })
    } catch (err) {
      notifyError(err)
    }
  }

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{
        width: 260,
        breakpoint: 'sm',
        collapsed: { mobile: !navOpened },
      }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="xs">
            <Burger
              opened={navOpened}
              onClick={nav.toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle folders"
            />
            <UnstyledButton component={Link} to="/">
              <Group gap="xs">
                <ThemeIcon size="lg" radius="md">
                  <IconCloud size={20} />
                </ThemeIcon>
                <Text fw={700} size="lg">
                  Online Drive
                </Text>
              </Group>
            </UnstyledButton>
          </Group>

          <Group gap="xs">
            <Button
              variant="default"
              color="gray"
              leftSection={<IconSearch size={16} />}
              rightSection={
                <Group gap={2} wrap="nowrap">
                  {keys('search').map((k) => (
                    <Kbd key={k} size="xs">
                      {k}
                    </Kbd>
                  ))}
                </Group>
              }
              onClick={spotlight.open}
              visibleFrom="sm"
              fw={400}
              c="dimmed"
              w={240}
              justify="space-between"
            >
              Search drive…
            </Button>
            <ActionIcon
              variant="default"
              size="lg"
              aria-label="Search drive"
              title="Search drive"
              onClick={spotlight.open}
              hiddenFrom="sm"
            >
              <IconSearch size={18} />
            </ActionIcon>
            {/* Settings. Menu content renders only when opened, so reading the stored color
                scheme here cannot cause a hydration mismatch. */}
            <Menu position="bottom-end" shadow="md" width={230}>
              <Menu.Target>
                <ActionIcon
                  variant="default"
                  size="lg"
                  aria-label="Settings"
                  title="Settings"
                >
                  <IconSettings size={18} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Appearance</Menu.Label>
                {SCHEMES.map(({ value, label, icon: Icon }) => (
                  <Menu.Item
                    key={value}
                    leftSection={<Icon size={16} />}
                    rightSection={
                      colorScheme === value ? <IconCheck size={14} /> : null
                    }
                    onClick={() => setColorScheme(value)}
                  >
                    {label}
                    {colorScheme === value && (
                      <VisuallyHidden> (current)</VisuallyHidden>
                    )}
                  </Menu.Item>
                ))}
                <Menu.Divider />
                <Menu.Label>Account</Menu.Label>
                <Menu.Item
                  leftSection={<IconKey size={16} />}
                  onClick={pw.open}
                >
                  Change password
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconKeyboard size={16} />}
                  rightSection={<KeyHint id="help" />}
                  onClick={keysHelp.open}
                >
                  Keyboard shortcuts
                </Menu.Item>
                {user.role === 'admin' && (
                  <>
                    <Menu.Divider />
                    <Menu.Label>Administration</Menu.Label>
                    <MenuItemLink
                      to="/admin/users"
                      leftSection={<IconUsers size={16} />}
                    >
                      Manage users
                    </MenuItemLink>
                  </>
                )}
              </Menu.Dropdown>
            </Menu>

            <Menu position="bottom-end" shadow="md" width={200}>
              <Menu.Target>
                <UnstyledButton aria-label="Account menu">
                  <Avatar color="blue" radius="xl" size={34}>
                    {user.username.slice(0, 2).toUpperCase()}
                  </Avatar>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>
                  {user.username} · {user.role}
                </Menu.Label>
                <Menu.Item
                  color="red"
                  leftSection={<IconLogout size={16} />}
                  onClick={signOut}
                >
                  Sign out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" aria-label="Folders">
        <AppShell.Section grow component={ScrollArea} type="auto">
          <FolderTree currentPath={currentFolder} />
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>

      <UploadPanel />
      <DriveSearch />
      <ChangePasswordModal opened={pwOpened} onClose={pw.close} />
      <ShortcutsDialog opened={keysOpened} onClose={keysHelp.close} />
    </AppShell>
  )
}
