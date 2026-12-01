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
}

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
