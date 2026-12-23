import { createError, defineHandler, getRouterParam } from 'nitro/h3'
import { and, eq } from 'drizzle-orm'
import { getDb, schema } from '../../../../../db'
import { requireAuth } from '../../../../../auth'
import { realtimeBus } from '../../../../../realtime/bus'

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const typeId = getRouterParam(event, 'id')
  const recordId = getRouterParam(event, 'recordId')
  if (!typeId || !recordId) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const db = getDb()
  const [typeRow] = await db.select().from(schema.types).where(eq(schema.types.id, typeId)).limit(1)
  await db
    .delete(schema.typeRecords)
    .where(and(eq(schema.typeRecords.id, recordId), eq(schema.typeRecords.typeId, typeId)))

  if (typeRow) {
    realtimeBus.emitDataChange({
      changeType: 'DELETED',
      typeName: typeRow.name,
      typeId,
      id: recordId,
      timestamp: Date.now(),
    })
  }

  return { ok: true }
})
