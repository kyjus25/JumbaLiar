import { createError, defineHandler, getRouterParam } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { realtimeBus } from '../../../realtime/bus'

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const db = getDb()
  await db.delete(schema.types).where(eq(schema.types.id, id))
  realtimeBus.emitUiChange({ resource: 'types', action: 'deleted', id, timestamp: Date.now() })
  return { ok: true }
})
