import { createError, defineHandler, getRouterParam } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { getDb, schema, UPLOADS_DIR } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const db = getDb()
  const [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)).limit(1)
  if (!asset) throw createError({ statusCode: 404, statusMessage: 'Asset not found' })

  const safePath = path.resolve(UPLOADS_DIR, path.basename(asset.filename))
  if (safePath.startsWith(path.resolve(UPLOADS_DIR))) {
    await unlink(safePath).catch(() => {})
  }

  await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, id))
  return { ok: true }
})
