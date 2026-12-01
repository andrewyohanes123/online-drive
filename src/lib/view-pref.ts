export type DriveView = 'list' | 'grid'

/** Cookie (not localStorage) so the server renders the same view → no flicker on load. */
export const DRIVE_VIEW_COOKIE = 'od_view'

export function parseDriveView(value: string | undefined): DriveView {
  return value === 'grid' ? 'grid' : 'list'
}

export function saveDriveView(view: DriveView) {
  document.cookie = `${DRIVE_VIEW_COOKIE}=${view}; Path=/; Max-Age=31536000; SameSite=Lax`
}
