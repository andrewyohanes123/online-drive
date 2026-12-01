import { getCookie } from '@tanstack/react-start/server'
import { DRIVE_VIEW_COOKIE, parseDriveView } from '#/lib/view-pref'

/** Per-browser UI preferences, read from cookies so SSR matches the client. */
export function readUiPrefs() {
  return { driveView: parseDriveView(getCookie(DRIVE_VIEW_COOKIE)) }
}
