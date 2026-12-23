import { createError, defineHandler, getRouterParam, readBody } from 'nitro/h3'
import { and, eq } from 'drizzle-orm'
import { getDb, schema } from '../../../../../db'
import { requireAuth } from '../../../../../auth'
import { realtimeBus } from '../../../../../realtime/bus'

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const typeId = getRouterParam(event, 'id')
  const recordId = getRouterParam(event, 'recordId')
  if (!typeId || !recordId) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const db = getDb()
  const [typeRow] = await db.select().from(schema.types).where(eq(schema.types.id, typeId)).limit(1)
  if (!typeRow) throw createError({ statusCode: 404, statusMessage: 'Type not found' })

  const body = await readBody(event)
  const data = typeof body === 'object' && body !== null ? body : {}
  const now = new Date()

  const actor = `${user.firstName} ${user.lastName}`.trim() || user.email
  const nextVersion = crypto.randomUUID()

  await db
    .update(schema.typeRecords)
    .set({ dataJson: JSON.stringify(data), updatedBy: actor, versionId: nextVersion, updatedAt: now })
    .where(and(eq(schema.typeRecords.id, recordId), eq(schema.typeRecords.typeId, typeId)))

  realtimeBus.emitDataChange({
    changeType: 'UPDATED',
    typeName: typeRow.name,
    typeId,
    id: recordId,
    data,
    timestamp: now.getTime(),
  })

  return { id: recordId, typeId, data, updatedAt: now }
})
