export type EntryType = 'folder' | 'file'

export interface DriveEntry {
  name: string
  /** path relative to the drive root, '/'-separated, no leading slash */
  path: string
  type: EntryType
  size: number
  /** epoch milliseconds */
  modifiedAt: number
  /** best-effort MIME type (files only) */
  mime: string | null
  /** the entry is a symbolic link (size/type/mtime describe its target) */
  isLink: boolean
  /**
   * Set when the entry is a symlink whose target can't be reached *from the server*
   * (e.g. not mounted into the Docker container). Such entries can only be renamed/deleted.
   */
  broken?: BrokenReason
  /** where a broken link points (only sent to admins) */
  linkTarget?: string
}

export type BrokenReason = 'missing' | 'denied' | 'loop' | 'error'

export interface DirListing {
  path: string
  entries: Array<DriveEntry>
}

/** A folder as shown in the tree / breadcrumb menus. */
export interface FolderNode {
  name: string
  path: string
  isLink: boolean
  /** whether it contains at least one subfolder (drives the expand arrow) */
  hasChildren: boolean
}
