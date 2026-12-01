import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Paper,
  PasswordInput,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useForm } from '@mantine/form'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import {
  IconDotsVertical,
  IconKey,
  IconShield,
  IconTrash,
  IconUser,
  IconUserPlus,
} from '@tabler/icons-react'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { errorMessage, notifyError } from '#/lib/errors'
import { passwordSchema, usernameSchema, zodField } from '#/lib/validation'
import {
  createUser,
  deleteUser,
  listUsers,
  resetUserPassword,
  setUserRole,
} from '#/server/fns/users'

export const Route = createFileRoute('/_authed/admin/users')({
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'admin') throw redirect({ to: '/' })
  },
  loader: () => listUsers(),
  head: () => ({ meta: [{ title: 'Users · Online Drive' }] }),
  component: UsersPage,
})

type Row = Awaited<ReturnType<typeof listUsers>>[number]

function UsersPage() {
  const users = Route.useLoaderData()
  const { user: me } = Route.useRouteContext()
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const [resetFor, setResetFor] = useState<Row | null>(null)

  const run = async (fn: () => Promise<unknown>, success: string) => {
    try {
      await fn()
      notifications.show({ color: 'teal', message: success })
      await router.invalidate()
    } catch (err) {
      notifyError(err)
    }
  }

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={3}>Users</Title>
        <Button
          leftSection={<IconUserPlus size={18} />}
          onClick={() => setCreateOpen(true)}
        >
          Add user
        </Button>
      </Group>
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={480}>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Username</Table.Th>
                <Table.Th>Role</Table.Th>
                <Table.Th>Created</Table.Th>
                <Table.Th w={48} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {users.map((u) => (
                <Table.Tr key={u.id}>
                  <Table.Td>
                    <Text fw={500} size="sm">
                      {u.username}
                      {u.id === me.id && (
                        <Text span c="dimmed" size="sm">
                          {' '}
                          (you)
                        </Text>
                      )}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge
                      variant="light"
                      color={u.role === 'admin' ? 'grape' : 'gray'}
                    >
                      {u.role}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c="dimmed" suppressHydrationWarning>
                      {new Date(u.createdAt).toLocaleDateString()}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Menu position="bottom-end" shadow="md" width={200}>
                      <Menu.Target>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          aria-label="Actions"
                        >
                          <IconDotsVertical size={16} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item
                          leftSection={<IconKey size={16} />}
                          onClick={() => setResetFor(u)}
                        >
                          Reset password
                        </Menu.Item>
                        {u.id !== me.id && (
                          <Menu.Item
                            leftSection={
                              u.role === 'admin' ? (
                                <IconUser size={16} />
                              ) : (
                                <IconShield size={16} />
                              )
                            }
                            onClick={() =>
                              run(
                                () =>
                                  setUserRole({
                                    data: {
                                      id: u.id,
                                      role:
                                        u.role === 'admin' ? 'user' : 'admin',
                                    },
                                  }),
                                'Role updated',
                              )
                            }
                          >
                            {u.role === 'admin'
                              ? 'Make regular user'
                              : 'Make admin'}
                          </Menu.Item>
                        )}
                        {u.id !== me.id && (
                          <Menu.Item
                            color="red"
                            leftSection={<IconTrash size={16} />}
                            onClick={() =>
                              modals.openConfirmModal({
                                title: `Delete user "${u.username}"?`,
                                centered: true,
                                children: (
                                  <Text size="sm">
                                    The account and its sessions are removed.
                                    Files in the drive are kept.
                                  </Text>
                                ),
                                labels: { confirm: 'Delete', cancel: 'Cancel' },
                                confirmProps: { color: 'red' },
                                onConfirm: () =>
                                  run(
                                    () => deleteUser({ data: { id: u.id } }),
                                    'User deleted',
                                  ),
                              })
                            }
                          >
                            Delete
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>

      <CreateUserModal
        opened={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => router.invalidate()}
      />
      <ResetPasswordModal user={resetFor} onClose={() => setResetFor(null)} />
    </Stack>
  )
}

function CreateUserModal({
  opened,
  onClose,
  onCreated,
}: {
  opened: boolean
  onClose: () => void
  onCreated: () => Promise<void>
}) {
  const [loading, setLoading] = useState(false)
  const form = useForm({
    initialValues: {
      username: '',
      password: '',
      role: 'user' as 'user' | 'admin',
    },
    validate: {
      username: zodField(usernameSchema),
      password: zodField(passwordSchema),
    },
  })
  const close = () => {
    form.reset()
    onClose()
  }
  const submit = form.onSubmit(async (values) => {
    setLoading(true)
    try {
      await createUser({ data: values })
      notifications.show({
        color: 'teal',
        message: `User "${values.username}" created`,
      })
      await onCreated()
      close()
    } catch (err) {
      form.setFieldError('username', errorMessage(err))
    } finally {
      setLoading(false)
    }
  })
  return (
    <Modal opened={opened} onClose={close} title="Add user" centered>
      <form onSubmit={submit}>
        <TextInput
          label="Username"
          autoComplete="off"
          data-autofocus
          {...form.getInputProps('username')}
        />
        <PasswordInput
          label="Password"
          autoComplete="new-password"
          mt="sm"
          {...form.getInputProps('password')}
        />
        <Text size="sm" fw={500} mt="sm" mb={4}>
          Role
        </Text>
        <SegmentedControl
          fullWidth
          data={[
            { label: 'User', value: 'user' },
            { label: 'Admin', value: 'admin' },
          ]}
          {...form.getInputProps('role')}
        />
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Create user
          </Button>
        </Group>
      </form>
    </Modal>
  )
}

function ResetPasswordModal({
  user,
  onClose,
}: {
  user: Row | null
  onClose: () => void
}) {
  const [loading, setLoading] = useState(false)
  const form = useForm({
    initialValues: { password: '' },
    validate: { password: zodField(passwordSchema) },
  })
  const close = () => {
    form.reset()
    onClose()
  }
  const submit = form.onSubmit(async ({ password }) => {
    if (!user) return
    setLoading(true)
    try {
      await resetUserPassword({ data: { id: user.id, password } })
      notifications.show({
        color: 'teal',
        message: `Password reset for "${user.username}"`,
      })
      close()
    } catch (err) {
      form.setFieldError('password', errorMessage(err))
    } finally {
      setLoading(false)
    }
  })
  return (
    <Modal
      opened={!!user}
      onClose={close}
      title={`Reset password · ${user?.username ?? ''}`}
      centered
    >
      <form onSubmit={submit}>
        <PasswordInput
          label="New password"
          description="The user will be signed out of all devices."
          autoComplete="new-password"
          data-autofocus
          {...form.getInputProps('password')}
        />
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Reset password
          </Button>
        </Group>
      </form>
    </Modal>
  )
}
