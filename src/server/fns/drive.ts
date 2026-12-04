import { createServerFn } from '@tanstack/react-start'
import { lt, or } from 'drizzle-orm'
import { z } from 'zod'
import { newToken, sha256 } from '../auth.server'
import { getDb } from '../db.server'
import { downloadTokens } from '../db/schema'
import { env } from '../env.server'
import { authMiddleware } from '../middleware'
import * as storage from '../storage.server'

const relPath = z.string().max(4096)
const relPaths = z.array(relPath).min(1).max(1000)

export const listDir = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator(z.object({ path: relPath }))
  .handler(({ data, context }) =>
    storage.listDir(data.path, {
      includeLinkTargets: context.user.role === 'admin',
    }),
  )

/**
 * Subfolders of several folders in one round trip (folder tree, breadcrumb menus).
 * Folders that vanished or are not folders come back as an empty list.
 * POST because the path list can be long.
 */
export const listFolders = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ paths: z.array(relPath).min(1).max(64) }))
  .handler(async ({ data }) => {
    const unique = [...new Set(data.paths)]
    const lists = await Promise.all(
      unique.map((p) => storage.listSubfolders(p).catch(() => [])),
    )
    return Object.fromEntries(unique.map((p, i) => [p, lists[i]]))
  })

export const createFolder = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ parent: relPath, name: z.string().min(1).max(255) }))
  .handler(async ({ data }) => ({
    path: await storage.createFolder(data.parent, data.name),
  }))

export const renameEntry = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ path: relPath, name: z.string().min(1).max(255) }))
  .handler(async ({ data }) => ({
    path: await storage.renameEntry(data.path, data.name),
  }))

export const moveEntries = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ paths: relPaths, destination: relPath }))
  .handler(async ({ data }) => {
    await storage.moveEntries(data.paths, data.destination)
    return { ok: true }
  })

export const copyEntries = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ paths: relPaths, destination: relPath }))
  .handler(async ({ data }) => ({
    paths: await storage.copyEntries(data.paths, data.destination),
  }))

/** Name search across the whole drive (bounded; see storage.searchEntries). */
export const searchDrive = createServerFn({ method: 'GET' })
  .middleware([authMiddleware])
  .validator(z.object({ query: z.string().trim().min(1).max(200) }))
  .handler(({ data, context }) =>
    storage.searchEntries(data.query, {
      includeLinkTargets: context.user.role === 'admin',
    }),
  )

export const deleteEntries = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ paths: relPaths }))
  .handler(async ({ data }) => {
    await storage.deleteEntries(data.paths)
    return { ok: true }
  })

/**
 * Issues a single-use download link for a file. The raw token is returned once and only
 * its hash is stored; redeeming it requires a signed-in session (see routes/d.$token.ts).
 */
export const createDownloadLink = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator(z.object({ path: relPath }))
  .handler(async ({ data, context }) => {
    const file = await storage.resolveFile(data.path)
    const db = await getDb()
    const token = newToken()
    const expiresAt = new Date(
      Date.now() + env().DOWNLOAD_LINK_TTL_HOURS * 60 * 60 * 1000,
    )
    await db.insert(downloadTokens).values({
      tokenHash: sha256(token),
      path: file.path,
      fileName: file.name,
      createdBy: context.user.id,
      expiresAt,
    })

    // prune links that were used or expired more than a week ago
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    void db
      .delete(downloadTokens)
      .where(
        or(
          lt(downloadTokens.expiresAt, weekAgo),
          lt(downloadTokens.usedAt, weekAgo),
        ),
      )
      .catch(() => {})

    return {
      url: `/d/${token}`,
      fileName: file.name,
      expiresAt: expiresAt.toISOString(),
    }
  })
