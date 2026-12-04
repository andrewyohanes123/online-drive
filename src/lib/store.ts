import { useSyncExternalStore } from 'react'

/** Minimal module-level store for small pieces of client state shared across the app. */
export function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const get = () => value
  return {
    get,
    set(next: T) {
      if (Object.is(next, value)) return
      value = next
      for (const l of listeners) l()
    },
    subscribe,
    /** React binding; the server snapshot is always the initial value. */
    use: (): T => useSyncExternalStore(subscribe, get, () => initial),
  }
}
