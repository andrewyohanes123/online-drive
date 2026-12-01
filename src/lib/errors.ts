import { notifications } from '@mantine/notifications'

export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    // zod validation errors from server fns arrive as a JSON array of issues
    if (err.message.startsWith('[')) {
      try {
        const issues = JSON.parse(err.message) as Array<{ message?: string }>
        if (issues[0]?.message) return issues[0].message
      } catch {
        // not JSON
      }
    }
    return err.message
  }
  return 'Something went wrong'
}

export function notifyError(err: unknown, title = 'Error') {
  notifications.show({ color: 'red', title, message: errorMessage(err) })
}

/** Only allow same-site relative redirects (prevents open redirects). */
export function safeRedirect(target: string | undefined): string {
  if (!target || !target.startsWith('/') || target.startsWith('//')) return '/'
  return target
}
