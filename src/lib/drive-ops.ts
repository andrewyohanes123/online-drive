import { notifications } from '@mantine/notifications'
import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { forgetPaths } from './clipboard'
import type { DropMode } from './dnd'
import { notifyDriveChanged } from './drive-events'
import { notifyError } from './errors'
import { folderLabel } from './format'
import { copyEntries, moveEntries } from '#/server/fns/drive'

/** `"report.pdf"` for one path, `3 items` for several. */
export function itemsLabel(paths: Array<string>): string {
  return paths.length === 1
    ? `“${paths[0].split('/').pop()}”`
    : `${paths.length} items`
}

/**
 * Move or copy entries into a folder, then refresh the listing and the folder tree.
 * Shared by drag & drop (listing, sidebar, breadcrumbs) and paste. Resolves to whether it
 * succeeded; failures are shown as a notification.
 */
export function useTransfer() {
  const router = useRouter()
  return useCallback(
    async (
      paths: Array<string>,
      destination: string,
      mode: DropMode,
    ): Promise<boolean> => {
      try {
        if (mode === 'copy') {
          await copyEntries({ data: { paths, destination } })
        } else {
          await moveEntries({ data: { paths, destination } })
          forgetPaths(paths)
        }
        notifications.show({
          message: `${mode === 'copy' ? 'Copied' : 'Moved'} ${itemsLabel(paths)} to ${folderLabel(destination)}`,
        })
        return true
      } catch (err) {
        notifyError(err, mode === 'copy' ? 'Copy failed' : 'Move failed')
        return false
      } finally {
        // refresh even after a failure: part of a batch may have gone through
        notifyDriveChanged()
        await router.invalidate()
      }
    },
    [router],
  )
}
