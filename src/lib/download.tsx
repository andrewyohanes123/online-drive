import {
  Alert,
  Button,
  CopyButton,
  Group,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconCheck, IconCopy, IconInfoCircle } from '@tabler/icons-react'
import { notifyError } from './errors'
import { createDownloadLink } from '#/server/fns/drive'

/** Creates a one-time link and redeems it immediately in this browser. */
export async function downloadFile(path: string) {
  try {
    const { url } = await createDownloadLink({ data: { path } })
    // full navigation: the browser downloads (Content-Disposition: attachment) and stays
    // on the page; if the link is rejected it lands on /link-invalid instead.
    window.location.assign(url)
  } catch (err) {
    notifyError(err, 'Download failed')
  }
}

/** Creates a one-time link and shows it so it can be shared with another signed-in user. */
export async function shareDownloadLink(path: string) {
  try {
    const link = await createDownloadLink({ data: { path } })
    const absolute = new URL(link.url, window.location.origin).href
    modals.open({
      title: 'One-time download link',
      size: 'lg',
      children: (
        <ShareLink
          url={absolute}
          fileName={link.fileName}
          expiresAt={link.expiresAt}
        />
      ),
    })
  } catch (err) {
    notifyError(err, 'Could not create link')
  }
}

function ShareLink({
  url,
  fileName,
  expiresAt,
}: {
  url: string
  fileName: string
  expiresAt: string
}) {
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard
  return (
    <Stack>
      <Text size="sm">
        Link for <b>{fileName}</b>
      </Text>
      <Group gap="xs" wrap="nowrap">
        <TextInput
          value={url}
          readOnly
          style={{ flex: 1 }}
          onFocus={(e) => e.currentTarget.select()}
        />
        {canCopy && (
          <CopyButton value={url}>
            {({ copied, copy }) => (
              <Button
                onClick={copy}
                color={copied ? 'teal' : undefined}
                leftSection={
                  copied ? <IconCheck size={16} /> : <IconCopy size={16} />
                }
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            )}
          </CopyButton>
        )}
      </Group>
      <Alert variant="light" icon={<IconInfoCircle size={16} />}>
        Works <b>once</b>, only for signed-in users, until{' '}
        {new Date(expiresAt).toLocaleString()}. Opening it yourself uses it up.
      </Alert>
    </Stack>
  )
}
