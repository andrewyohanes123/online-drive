import { Alert, Button, PasswordInput, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { IconAlertCircle } from '@tabler/icons-react'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import { AuthCard } from '#/components/AuthCard'
import { errorMessage, safeRedirect } from '#/lib/errors'
import { login } from '#/server/fns/auth'

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ redirect: z.string().optional() }),
  beforeLoad: ({ context, search }) => {
    if (context.auth.needsSetup) throw redirect({ to: '/setup' })
    if (context.auth.user) {
      const target = safeRedirect(search.redirect)
      // /d/<token> is a server route, so it needs a real document request
      throw redirect({ href: target, reloadDocument: target.startsWith('/d/') })
    }
  },
  head: () => ({ meta: [{ title: 'Sign in · Online Drive' }] }),
  component: LoginPage,
})

function LoginPage() {
  const router = useRouter()
  const search = Route.useSearch()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const form = useForm({
    initialValues: { username: '', password: '' },
    validate: {
      username: (v) => (v.trim() ? null : 'Enter your username'),
      password: (v) => (v ? null : 'Enter your password'),
    },
  })

  const submit = form.onSubmit(async (values) => {
    setLoading(true)
    setError(null)
    try {
      await login({ data: values })
      const target = safeRedirect(search.redirect)
      if (target.startsWith('/d/')) {
        // one-time download links are server routes: full navigation
        window.location.assign(target)
        return
      }
      await router.invalidate()
      await router.navigate({ href: target })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  })

  return (
    <AuthCard
      title="Sign in"
      subtitle={
        search.redirect?.startsWith('/d/')
          ? 'Sign in to start your download.'
          : 'Welcome back.'
      }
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
          autoComplete="current-password"
          mt="sm"
          {...form.getInputProps('password')}
        />
        <Button type="submit" fullWidth mt="xl" loading={loading}>
          Sign in
        </Button>
      </form>
    </AuthCard>
  )
}
