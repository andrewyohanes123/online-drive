/**
 * Tiny client-side signal: "the folder structure may have changed".
 * Fired after create / rename / move / delete and finished uploads, so views that keep
 * their own cache (the sidebar folder tree) can refresh.
 */
type Listener = () => void

const listeners = new Set<Listener>()

export function notifyDriveChanged() {
  for (const l of listeners) l()
}

export function onDriveChanged(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
