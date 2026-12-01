import { Button, Text, ThemeIcon } from '@mantine/core'
import { IconLinkOff } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { AuthCard } from '#/components/AuthCard'

const MESSAGES = {
  used: {
    title: 'Link already used',
    body: 'Download links work only once. Ask for a new link to download this file again.',
  },
  expired: {
    title: 'Link expired',
    body: 'This download link was not used in time. Ask for a new link.',
  },
  missing: {
    title: 'File no longer available',
    body: 'The file behind this link was moved, renamed or deleted.',
  },
  invalid: {
    title: 'Invalid link',
    body: 'This download link is not valid.',
  },
} as const

export const Route = createFileRoute('/link-invalid')({
  validateSearch: z.object({
    reason: z.enum(['used', 'expired', 'missing', 'invalid']).catch('invalid'),
  }),
  head: () => ({ meta: [{ title: 'Link unavailable · Online Drive' }] }),
  component: LinkInvalidPage,
})

function LinkInvalidPage() {
  const { reason } = Route.useSearch()
  const msg = MESSAGES[reason]
  return (
    <AuthCard title={msg.title}>
      <ThemeIcon size={48} radius="xl" variant="light" color="orange">
        <IconLinkOff size={26} />
      </ThemeIcon>
      <Text c="dimmed">{msg.body}</Text>
      <Button component={Link} to="/" variant="light">
        Go to My Drive
      </Button>
    </AuthCard>
  )
}
