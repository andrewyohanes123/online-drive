import { Alert, Button, PasswordInput, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { IconAlertCircle } from '@tabler/icons-react'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AuthCard } from '#/components/AuthCard'
import { errorMessage } from '#/lib/errors'
import { passwordSchema, usernameSchema, zodField } from '#/lib/validation'
import { setupAdmin } from '#/server/fns/auth'

export const Route = createFileRoute('/setup')({
  beforeLoad: ({ context }) => {
    if (!context.auth.needsSetup) throw redirect({ to: '/' })
  },
  head: () => ({ meta: [{ title: 'Set up · Online Drive' }] }),
  component: SetupPage,
})

function SetupPage() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const form = useForm({
    initialValues: { username: '', password: '', confirm: '' },
    validate: {
      username: zodField(usernameSchema),
      password: zodField(passwordSchema),
      confirm: (v, values) =>
        v === values.password ? null : 'Passwords do not match',
    },
  })

  const submit = form.onSubmit(async ({ username, password }) => {
    setLoading(true)
    setError(null)
    try {
      await setupAdmin({ data: { username, password } })
      await router.invalidate()
      await router.navigate({ to: '/' })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  })

  return (
    <AuthCard
      title="Create the admin account"
      subtitle="This is a one-time setup. The admin can add other users later."
    >
      <form onSubmit={submit}>
        {error && (
          <Alert color="red" icon={<IconAlertCircle size={16} />} mb="md">
            {error}
          </Alert>
        )}
        <TextInput
          label="Username"
          autoComplete="username"
          autoFocus
          {...form.getInputProps('username')}
        />
        <PasswordInput
          label="Password"
          autoComplete="new-password"
          mt="sm"
          {...form.getInputProps('password')}
        />
        <PasswordInput
          label="Confirm password"
          autoComplete="new-password"
          mt="sm"
          {...form.getInputProps('confirm')}
        />
        <Button type="submit" fullWidth mt="xl" loading={loading}>
          Create admin & sign in
        </Button>
      </form>
    </AuthCard>
  )
}
