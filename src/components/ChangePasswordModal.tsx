import { Button, Group, Modal, PasswordInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { notifications } from '@mantine/notifications'
import { useState } from 'react'
import { errorMessage } from '#/lib/errors'
import { passwordSchema, zodField } from '#/lib/validation'
import { changePassword } from '#/server/fns/auth'

export function ChangePasswordModal({
  opened,
  onClose,
}: {
  opened: boolean
  onClose: () => void
}) {
  const [loading, setLoading] = useState(false)
  const form = useForm({
    initialValues: { currentPassword: '', newPassword: '', confirm: '' },
    validate: {
      currentPassword: (v) => (v ? null : 'Required'),
      newPassword: zodField(passwordSchema),
      confirm: (v, values) =>
        v === values.newPassword ? null : 'Passwords do not match',
    },
  })

  const close = () => {
    form.reset()
    onClose()
  }

  const submit = form.onSubmit(async ({ currentPassword, newPassword }) => {
    setLoading(true)
    try {
      await changePassword({ data: { currentPassword, newPassword } })
      notifications.show({ color: 'teal', message: 'Password changed' })
      close()
    } catch (err) {
      form.setFieldError('currentPassword', errorMessage(err))
    } finally {
      setLoading(false)
    }
  })

  return (
    <Modal opened={opened} onClose={close} title="Change password" centered>
      <form onSubmit={submit}>
        <PasswordInput
          label="Current password"
          autoComplete="current-password"
          {...form.getInputProps('currentPassword')}
        />
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          mt="sm"
          {...form.getInputProps('newPassword')}
        />
        <PasswordInput
          label="Confirm new password"
          autoComplete="new-password"
          mt="sm"
          {...form.getInputProps('confirm')}
        />
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Change password
          </Button>
        </Group>
      </form>
    </Modal>
  )
}
