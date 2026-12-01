import { randomUUID } from 'node:crypto'
import { constants as fsConstants, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import mime from 'mime'
import { env } from './env.server'
import type {
  BrokenReason,
  DirListing,
  DriveEntry,
  FolderNode,
} from '#/lib/types'

/** Internal scratch dir for in-flight uploads (same filesystem → atomic moves). Hidden from the UI. */
export const TMP_DIR = '.online-drive-tmp'

export class StorageError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message)
  }
}

// ---------------------------------------------------------------------------
// Root & path safety
// ---------------------------------------------------------------------------

let rootReady: Promise<string> | undefined

/** Absolute, symlink-resolved storage root (created on first use). */
export function storageRoot(): Promise<string> {
  if (!rootReady) {
    rootReady = (async () => {
      const root = env().STORAGE_ROOT
      await fs.mkdir(path.join(root, TMP_DIR), { recursive: true })
      void cleanupStaleTmp(root)
      void reportBrokenTopLevelLinks(root)
      return fs.realpath(root)
    })()
    rootReady.catch(() => {
      rootReady = undefined
    })
  }
  return rootReady
}

async function cleanupStaleTmp(root: string) {
  const dir = path.join(root, TMP_DIR)
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  try {
    for (const name of await fs.readdir(dir)) {
      const p = path.join(dir, name)
      const st = await fs.stat(p).catch(() => null)
      if (st && st.mtimeMs < cutoff) await fs.rm(p, { force: true })
    }
  } catch {
    // best effort
  }
}

// ---------------------------------------------------------------------------
// Broken symlinks
//
// A symlink is resolved by the filesystem the *server* sees. In Docker that is the
// container: a link to /mnt/media (or a relative link leaving the storage dir) is broken
// unless that path is mounted into the container too. Such links are listed as
// "unavailable" and logged once so the operator can see why.
// ---------------------------------------------------------------------------

function brokenReason(err: unknown): BrokenReason {
  const code = (err as NodeJS.ErrnoException | undefined)?.code
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'missing'
  if (code === 'EACCES' || code === 'EPERM') return 'denied'
  if (code === 'ELOOP') return 'loop'
  return 'error'
}

const REASON_TEXT: Record<BrokenReason, string> = {
  missing: 'target not found',
  denied: 'permission denied',
  loop: 'symlink loop',
  error: 'target unreadable',
}

const warnedBrokenLinks = new Set<string>()

function warnBrokenLink(
  relPath: string,
  target: string,
  reason: BrokenReason,
): void {
  const key = `${relPath}\0${target}\0${reason}`
  if (warnedBrokenLinks.has(key)) return
  warnedBrokenLinks.add(key)
  console.warn(
    `[storage] broken symlink "${relPath}" -> ${target} (${REASON_TEXT[reason]} inside this server). ` +
      'In Docker the target must be mounted into the container and readable by uid 1000 — see README "Symbolic links".',
  )
}

/** Startup check: surface broken links in the logs before anyone opens the folder. */
async function reportBrokenTopLevelLinks(root: string) {
  try {
    const dirents = await fs.readdir(root, { withFileTypes: true })
    for (const d of dirents) {
      if (!d.isSymbolicLink()) continue
      const abs = path.join(root, d.name)
      try {
        await fs.stat(abs)
      } catch (err) {
        const target = await fs.readlink(abs).catch(() => '?')
        warnBrokenLink(d.name, target, brokenReason(err))
      }
    }
  } catch {
    // best effort
  }
}

/** Normalises a client-supplied relative path into clean segments. */
export function splitRel(rel: string): Array<string> {
  if (rel.includes('\0')) throw new StorageError('Invalid path')
  const segments = rel.split('/').filter((s) => s !== '' && s !== '.')
  for (const s of segments) {
    if (s === '..') throw new StorageError('Invalid path')
  }
  if (segments[0] === TMP_DIR) throw new StorageError('Not found', 404)
  return segments
}

export function joinRel(...parts: Array<string>): string {
  return splitRel(parts.join('/')).join('/')
}

function isInside(root: string, abs: string): boolean {
  const rel = path.relative(root, abs)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/**
 * Resolves a drive-relative path to an absolute path under the storage root.
 *
 * Containment is lexical: `splitRel` rejects `..`, NUL and the internal tmp dir, so a client
 * path can only name something *under* the root. Symlinks inside the root are followed
 * wherever they point (read and write) — users cannot create symlinks through the app, so
 * which outside locations are exposed is decided solely by the host operator.
 */
export async function resolveSafe(rel: string): Promise<string> {
  const root = await storageRoot()
  const abs = path.join(root, ...splitRel(rel))
  if (!isInside(root, abs)) throw new StorageError('Invalid path')
  return abs
}

export function validateName(name: string): string {
  const n = name.trim()
  if (
    !n ||
    n === '.' ||
    n === '..' ||
    /[/\\\0]/.test(n) ||
    Buffer.byteLength(n) > 255
  ) {
    throw new StorageError('Invalid name')
  }
  if (n === TMP_DIR) throw new StorageError('This name is reserved')
  return n
}

async function exists(abs: string): Promise<boolean> {
  try {
    await fs.lstat(abs)
    return true
  } catch {
    return false
  }
}

/** `report.pdf` → `report (1).pdf`, `report (2).pdf`, … */
export async function uniqueName(
  dirAbs: string,
  name: string,
): Promise<string> {
  if (!(await exists(path.join(dirAbs, name)))) return name
  const ext = path.extname(name)
  const base = ext && ext !== name ? name.slice(0, -ext.length) : name
  const suffix = ext && ext !== name ? ext : ''
  for (let i = 1; i < 10_000; i++) {
    const candidate = `${base} (${i})${suffix}`
    if (!(await exists(path.join(dirAbs, candidate)))) return candidate
  }
  throw new StorageError('Could not find a free file name', 409)
}

export function mimeFor(name: string): string | null {
  return mime.getType(name)
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export async function listDir(
  rel: string,
  opts: { includeLinkTargets?: boolean } = {},
): Promise<DirListing> {
  const segments = splitRel(rel)
  const relPath = segments.join('/')
  const abs = await resolveSafe(relPath)

  let dirents
  try {
    dirents = await fs.readdir(abs, { withFileTypes: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'ENOENT') throw new StorageError('Folder not found', 404)
    if (code === 'ENOTDIR') throw new StorageError('Not a folder', 400)
    throw err
  }

  const entries = await Promise.all(
    dirents.map(async (d): Promise<DriveEntry | null> => {
      if (segments.length === 0 && d.name === TMP_DIR) return null
      const childAbs = path.join(abs, d.name)
      const childPath = relPath ? `${relPath}/${d.name}` : d.name
      try {
        const st = await fs.stat(childAbs) // follows links
        const isDir = st.isDirectory()
        if (!isDir && !st.isFile()) return null
        return {
          name: d.name,
          path: childPath,
          type: isDir ? 'folder' : 'file',
          size: isDir ? 0 : st.size,
          modifiedAt: st.mtimeMs,
          mime: isDir ? null : mimeFor(d.name),
          isLink: d.isSymbolicLink(),
        }
      } catch (err) {
        if (!d.isSymbolicLink()) return null // vanished / unreadable plain entry
        // broken link: list it (flagged) instead of silently hiding it
        const [target, lst] = await Promise.all([
          fs.readlink(childAbs).catch(() => '?'),
          fs.lstat(childAbs).catch(() => null),
        ])
        const reason = brokenReason(err)
        warnBrokenLink(childPath, target, reason)
        return {
          name: d.name,
          path: childPath,
          type: 'file',
          size: 0,
          modifiedAt: lst?.mtimeMs ?? 0,
          mime: null,
          isLink: true,
          broken: reason,
          // host paths are only revealed to admins
          linkTarget: opts.includeLinkTargets ? target : undefined,
        }
      }
    }),
  )

  return {
    path: relPath,
    entries: entries
      .filter((e): e is DriveEntry => e !== null)
      .sort((a, b) =>
        a.type === b.type
          ? a.name.localeCompare(b.name, undefined, {
              numeric: true,
              sensitivity: 'base',
            })
          : a.type === 'folder'
            ? -1
            : 1,
      ),
  }
}

/** Runs `fn` over `items` with at most `limit` in flight (avoids EMFILE on huge folders). */
async function mapLimit<TItem, TResult>(
  items: Array<TItem>,
  limit: number,
  fn: (item: TItem) => Promise<TResult>,
): Promise<Array<TResult>> {
  const out = new Array<TResult>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  )
  return out
}

/** Cheap "does this folder contain a subfolder?" — stops at the first hit or after 256 entries. */
async function hasSubfolder(dirAbs: string): Promise<boolean> {
  let dir
  try {
    dir = await fs.opendir(dirAbs, { bufferSize: 64 })
  } catch {
    return false
  }
  let seen = 0
  // the iterator closes the Dir handle on completion and on early return
  for await (const d of dir) {
    if (d.isDirectory()) return true
    if (d.isSymbolicLink()) {
      const st = await fs.stat(path.join(dirAbs, d.name)).catch(() => null)
      if (st?.isDirectory()) return true
    }
    if (++seen >= 256) return true // big folder: assume yes rather than scanning it all
  }
  return false
}

/** Subfolders of `rel` (following symlinks), for the folder tree and breadcrumb menus. */
export async function listSubfolders(rel: string): Promise<Array<FolderNode>> {
  const segments = splitRel(rel)
  const relPath = segments.join('/')
  const abs = await resolveSafe(relPath)
  let dirents
  try {
    dirents = await fs.readdir(abs, { withFileTypes: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'ENOENT') throw new StorageError('Folder not found', 404)
    if (code === 'ENOTDIR') throw new StorageError('Not a folder', 400)
    throw err
  }

  const candidates = dirents.filter(
    (d) =>
      (d.isDirectory() || d.isSymbolicLink()) &&
      !(segments.length === 0 && d.name === TMP_DIR),
  )
  const folders = await mapLimit(candidates, 16, async (d) => {
    const childAbs = path.join(abs, d.name)
    const isLink = d.isSymbolicLink()
    if (isLink) {
      const st = await fs.stat(childAbs).catch(() => null)
      if (!st?.isDirectory()) return null
    }
    return {
      name: d.name,
      path: relPath ? `${relPath}/${d.name}` : d.name,
      isLink,
      hasChildren: await hasSubfolder(childAbs),
    } satisfies FolderNode
  })

  return folders
    .filter((f): f is FolderNode => f !== null)
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    )
}

/** Resolves a path that must be an existing regular file. */
export async function resolveFile(rel: string) {
  const segments = splitRel(rel)
  if (segments.length === 0) throw new StorageError('Not found', 404)
  const abs = await resolveSafe(segments.join('/'))
  const st = await fs.stat(abs).catch(() => null)
  if (!st || !st.isFile()) throw new StorageError('File not found', 404)
  const name = segments[segments.length - 1]
  return { abs, stat: st, name, path: segments.join('/') }
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

export async function createFolder(parentRel: string, name: string) {
  const n = validateName(name)
  const parentAbs = await resolveSafe(parentRel)
  const st = await fs.stat(parentAbs).catch(() => null)
  if (!st?.isDirectory()) throw new StorageError('Parent folder not found', 404)
  try {
    await fs.mkdir(path.join(parentAbs, n))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new StorageError(`"${n}" already exists`, 409)
    }
    throw err
  }
  return joinRel(parentRel, n)
}

export async function renameEntry(rel: string, newName: string) {
  const segments = splitRel(rel)
  if (segments.length === 0) throw new StorageError('Cannot rename the root')
  const n = validateName(newName)
  const fromAbs = await resolveSafe(segments.join('/'))
  if (!(await exists(fromAbs))) throw new StorageError('Not found', 404)
  const parentRel = segments.slice(0, -1).join('/')
  const toAbs = await resolveSafe(joinRel(parentRel, n))
  if (segments[segments.length - 1] === n) return segments.join('/')
  if (await exists(toAbs)) throw new StorageError(`"${n}" already exists`, 409)
  await fs.rename(fromAbs, toAbs)
  return joinRel(parentRel, n)
}

export async function moveEntries(rels: Array<string>, destRel: string) {
  const dest = splitRel(destRel)
  const destAbs = await resolveSafe(dest.join('/'))
  const st = await fs.stat(destAbs).catch(() => null)
  if (!st?.isDirectory())
    throw new StorageError('Destination folder not found', 404)

  for (const rel of rels) {
    const src = splitRel(rel)
    if (src.length === 0) throw new StorageError('Cannot move the root')
    const srcPath = src.join('/')
    const destPath = dest.join('/')
    if (destPath === srcPath || destPath.startsWith(`${srcPath}/`)) {
      throw new StorageError('Cannot move a folder into itself')
    }
    if (src.slice(0, -1).join('/') === destPath) continue // already there
    const fromAbs = await resolveSafe(srcPath)
    const fromStat = await fs.lstat(fromAbs).catch(() => null)
    if (!fromStat) throw new StorageError(`Not found: ${srcPath}`, 404)
    // A real folder must not end up inside itself via a symlinked destination.
    // (Moving a link entry only moves the link, so it needs no check.)
    if (fromStat.isDirectory()) {
      const [realSrc, realDest] = await Promise.all([
        fs.realpath(fromAbs),
        fs.realpath(destAbs),
      ])
      if (isInside(realSrc, realDest)) {
        throw new StorageError('Cannot move a folder into itself')
      }
    }
    const name = await uniqueName(destAbs, src[src.length - 1])
    const toAbs = path.join(destAbs, name)
    try {
      await fs.rename(fromAbs, toAbs)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err
      // different mount inside the volume: copy then delete
      await fs.cp(fromAbs, toAbs, { recursive: true, errorOnExist: true })
      await fs.rm(fromAbs, { recursive: true })
    }
  }
}

export async function deleteEntries(rels: Array<string>) {
  for (const rel of rels) {
    const segments = splitRel(rel)
    if (segments.length === 0) throw new StorageError('Cannot delete the root')
    const abs = await resolveSafe(segments.join('/'))
    await fs.rm(abs, { recursive: true, force: true })
  }
}

/** mkdir -p for a drive-relative folder path, validating each new segment. */
async function ensureDir(rel: string): Promise<string> {
  const segments = splitRel(rel)
  let current = ''
  for (const s of segments) {
    current = current ? `${current}/${s}` : s
    const abs = await resolveSafe(current)
    const st = await fs.stat(abs).catch(() => null)
    if (st?.isDirectory()) continue
    if (st)
      throw new StorageError(`"${current}" exists and is not a folder`, 409)
    validateName(s)
    await fs.mkdir(abs).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'EEXIST') throw err
    })
  }
  return resolveSafe(segments.join('/'))
}

/**
 * Streams an upload to a temp file, then atomically places it at
 * `<dirRel>/<relativePath>` without overwriting anything (auto-renames on conflict).
 */
export async function saveUpload(
  dirRel: string,
  relativePath: string,
  body: Readable,
): Promise<{ path: string; name: string }> {
  const parts = splitRel(relativePath)
  if (parts.length === 0) throw new StorageError('Missing file name')
  const fileName = validateName(parts[parts.length - 1])
  for (const p of parts.slice(0, -1)) validateName(p)

  const root = await storageRoot()
  const tmp = path.join(root, TMP_DIR, randomUUID())
  try {
    await pipeline(body, createWriteStream(tmp, { flags: 'wx' }))
    const targetRel = joinRel(dirRel, ...parts.slice(0, -1))
    const targetAbs = await ensureDir(targetRel)

    for (let attempt = 0; attempt < 20; attempt++) {
      const name = await uniqueName(targetAbs, fileName)
      const finalAbs = path.join(targetAbs, name)
      try {
        // link() never clobbers: fails with EEXIST if a concurrent upload took the name
        await fs.link(tmp, finalAbs)
        await fs.unlink(tmp)
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code
        if (code === 'EEXIST') continue
        if (code === 'EXDEV') {
          // target is on another filesystem (e.g. a symlinked disk): copy without clobbering
          try {
            await fs.copyFile(tmp, finalAbs, fsConstants.COPYFILE_EXCL)
          } catch (copyErr) {
            if ((copyErr as NodeJS.ErrnoException).code === 'EEXIST') continue
            throw copyErr
          }
          await fs.unlink(tmp)
        } else if (
          code === 'EPERM' ||
          code === 'ENOTSUP' ||
          code === 'EOPNOTSUPP'
        ) {
          // filesystem without hard links (some network/FUSE mounts)
          await fs.rename(tmp, finalAbs)
        } else {
          throw err
        }
      }
      return { path: joinRel(targetRel, name), name }
    }
    throw new StorageError('Could not store file', 409)
  } catch (err) {
    await fs.rm(tmp, { force: true })
    throw err
  }
}
